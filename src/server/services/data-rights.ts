import "server-only";

import { and, eq, inArray, isNull, max, ne } from "drizzle-orm";
import { z } from "zod";

import { createDeletionRequestInput, executeDeletionRequestInput, resolveDeletionRequestInput } from "@/contracts/data-rights";
import { deletedParticipantAlias } from "@/domain/profiles/deleted-participant";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { account, session, user } from "@/server/db/auth-schema";
import { auditEvents, badgeAwards, consentEvents, deletionRequests, deviceConnections, disputeEvents, disputes, evidenceFiles, evidenceReviews, importRows, invitations, markerSources, measurements, memberships, outbox, participantNotices, participants, publications, roleGrants, scoreSnapshots, scoringProfiles, wearableDailyValues } from "@/server/db/schema";
import { env } from "@/server/env";
import { recordAuditEvent } from "@/server/db/audit";
import { releasedCredentialColumns, revokeAtProvider, revokeDepsFromEnv, type ProviderRevocation, type ReleasedCredentials, type RevokeDeps } from "@/server/integrations/revoke";
import { deleteFriendshipsAndRequestsOf } from "@/server/services/friends";
import { finalizePrivateDeletionOperation, rollbackStagedPrivateDeletion, stagePrivateFilesForDeletion, type StagedPrivateDeletion } from "@/server/storage/private-files";

export class DataRightsError extends Error {
  constructor(readonly code: "profile_not_found" | "inactive_membership" | "pending_request_exists" | "not_found" | "already_resolved" | "execution_not_approved" | "retention_policy_unverified" | "retention_policy_version_mismatch" | "published_history_blocked" | "open_dispute_blocked") {
    super(code);
    this.name = "DataRightsError";
  }
}

type ErasureSummary = { deviceConnections: number; wearableDailyValues: number; measurements: number; scoringProfiles: number; snapshots: number; badges: number; disputes: number; evidenceFiles: number; friendships: number; friendRequests: number; privateObjectsStaged: number; privateObjectsMissing: number; consentsRetained: number; auditHistoryRetained: true };

export async function createOwnDeletionRequest(userId: string, rawInput: z.input<typeof createDeletionRequestInput>) {
  const input = createDeletionRequestInput.parse(rawInput);
  return db.transaction(async (tx) => {
    const [profile] = await tx.select({ id: participants.id, groupId: participants.groupId, status: memberships.status })
      .from(participants).innerJoin(memberships, and(
        eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId),
      )).where(eq(participants.userId, userId)).for("update").limit(1);
    if (!profile) throw new DataRightsError("profile_not_found");
    if (profile.status !== "active") throw new DataRightsError("inactive_membership");
    const [pending] = await tx.select({ id: deletionRequests.id }).from(deletionRequests).where(and(
      eq(deletionRequests.participantId, profile.id), eq(deletionRequests.state, "pending"),
    )).limit(1);
    if (pending) throw new DataRightsError("pending_request_exists");
    const [created] = await tx.insert(deletionRequests).values({
      groupId: profile.groupId,
      participantId: profile.id,
      requestedBy: userId,
      reason: input.reason,
    }).returning({ id: deletionRequests.id, createdAt: deletionRequests.createdAt });
    if (!created) throw new Error("Deletion request insert returned no row");
    await tx.insert(auditEvents).values({
      actorId: userId,
      action: "data_deletion.requested",
      entityType: "deletion_request",
      entityId: created.id,
      revision: 1,
      reason: "participant_self_service",
      correlationId: input.correlationId,
      metadata: { groupId: profile.groupId, participantId: profile.id },
    });
    return { id: created.id, state: "pending" as const, createdAt: created.createdAt };
  });
}

export async function resolveDeletionRequest(actorId: string, rawInput: z.input<typeof resolveDeletionRequestInput>, now = new Date()) {
  const input = resolveDeletionRequestInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_data_rights");
  return db.transaction(async (tx) => {
    const [request] = await tx.select({ id: deletionRequests.id, participantId: deletionRequests.participantId, state: deletionRequests.state })
      .from(deletionRequests).where(and(eq(deletionRequests.id, input.requestId), eq(deletionRequests.groupId, input.groupId)))
      .for("update").limit(1);
    if (!request) throw new DataRightsError("not_found");
    if (request.state !== "pending") throw new DataRightsError("already_resolved");
    await tx.update(deletionRequests).set({
      state: "resolved",
      outcome: input.outcome,
      resolutionRationale: input.rationale,
      resolvedBy: actorId,
      resolvedAt: now,
    }).where(eq(deletionRequests.id, request.id));
    const [revision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(
      eq(auditEvents.entityType, "deletion_request"), eq(auditEvents.entityId, request.id),
    ));
    await tx.insert(auditEvents).values({
      actorId,
      action: "data_deletion.resolved",
      entityType: "deletion_request",
      entityId: request.id,
      revision: Number(revision?.value ?? 0) + 1,
      reason: input.rationale,
      correlationId: input.correlationId,
      metadata: { groupId: input.groupId, participantId: request.participantId, outcome: input.outcome },
    });
    return { id: request.id, state: "resolved" as const, outcome: input.outcome, resolvedAt: now };
  });
}

export async function executeDeletionRequest(actorId: string, rawInput: z.input<typeof executeDeletionRequestInput>, now = new Date(), revokeDeps: RevokeDeps = revokeDepsFromEnv()) {
  const input = executeDeletionRequestInput.parse(rawInput);
  if (!env.RETENTION_POLICY_VERIFIED || !env.RETENTION_POLICY_VERSION) throw new DataRightsError("retention_policy_unverified");
  if (input.policyVersion !== env.RETENTION_POLICY_VERSION) throw new DataRightsError("retention_policy_version_mismatch");
  await requireActorGroupAction(actorId, input.groupId, "manage_data_rights");
  let stagedDeletion: StagedPrivateDeletion | null = null;
  let committed = false;
  let cleanupOperationId = input.correlationId;
  try {
    const result = await db.transaction(async (tx) => {
      const [request] = await tx.select({
        id: deletionRequests.id, participantId: deletionRequests.participantId, outcome: deletionRequests.outcome,
        executionCorrelationId: deletionRequests.executionCorrelationId, executionSummary: deletionRequests.executionSummary, executedAt: deletionRequests.executedAt,
      }).from(deletionRequests).where(and(eq(deletionRequests.id, input.requestId), eq(deletionRequests.groupId, input.groupId))).for("update").limit(1);
      if (!request) throw new DataRightsError("not_found");
      if (request.executionCorrelationId) {
        cleanupOperationId = request.executionCorrelationId;
        return { id: request.id, executedAt: request.executedAt!, summary: request.executionSummary as ErasureSummary, replayed: true as const, participantId: request.participantId, released: [] as Array<ReleasedCredentials & { id: string }> };
      }
      if (request.outcome !== "approved_for_execution") throw new DataRightsError("execution_not_approved");
      const [published] = await tx.select({ id: scoreSnapshots.id }).from(scoreSnapshots).innerJoin(publications, eq(publications.runId, scoreSnapshots.runId)).where(eq(scoreSnapshots.participantId, request.participantId)).limit(1);
      if (published) throw new DataRightsError("published_history_blocked");
      const [openDispute] = await tx.select({ id: disputes.id }).from(disputes).where(and(eq(disputes.participantId, request.participantId), ne(disputes.state, "resolved"))).limit(1);
      if (openDispute) throw new DataRightsError("open_dispute_blocked");
      const [profile] = await tx.select({ userId: participants.userId, photoStorageKey: participants.photoStorageKey }).from(participants).where(eq(participants.id, request.participantId)).limit(1);
      if (!profile?.userId) throw new DataRightsError("profile_not_found");
      const fileRows = await tx.select({ id: evidenceFiles.id, storageKey: evidenceFiles.storageKey }).from(evidenceFiles).where(eq(evidenceFiles.participantId, request.participantId));
      const measurementRows = await tx.select({ id: measurements.id }).from(measurements).where(eq(measurements.participantId, request.participantId));
      const scoringRows = await tx.select({ id: scoringProfiles.id }).from(scoringProfiles).where(eq(scoringProfiles.participantId, request.participantId));
      const snapshotRows = await tx.select({ id: scoreSnapshots.id }).from(scoreSnapshots).where(eq(scoreSnapshots.participantId, request.participantId));
      const badgeRows = await tx.select({ id: badgeAwards.id }).from(badgeAwards).where(eq(badgeAwards.participantId, request.participantId));
      const disputeRows = await tx.select({ id: disputes.id }).from(disputes).where(eq(disputes.participantId, request.participantId));
      const consentRows = await tx.select({ id: consentEvents.id }).from(consentEvents).where(eq(consentEvents.participantId, request.participantId));
      const connectionRows = await tx.select({ id: deviceConnections.id, revokedAt: deviceConnections.revokedAt, ...releasedCredentialColumns })
        .from(deviceConnections).where(eq(deviceConnections.participantId, request.participantId));
      const dailyValueRows = await tx.select({ id: wearableDailyValues.id }).from(wearableDailyValues).where(eq(wearableDailyValues.participantId, request.participantId));
      // Provider credentials go before any other data (retention runbook). The grants are revoked at the provider once
      // this commits, so a rollback never leaves a revoked grant behind rows that were kept.
      const released = connectionRows.filter((connection) => !connection.revokedAt);
      await tx.delete(wearableDailyValues).where(eq(wearableDailyValues.participantId, request.participantId));
      await tx.delete(markerSources).where(eq(markerSources.participantId, request.participantId));
      await tx.delete(deviceConnections).where(eq(deviceConnections.participantId, request.participantId));
      const storageKeys = [...fileRows.map((row) => row.storageKey), ...(profile.photoStorageKey ? [profile.photoStorageKey] : [])];
      stagedDeletion = await stagePrivateFilesForDeletion(storageKeys, input.correlationId);
      const measurementIds = measurementRows.map((row) => row.id);
      const disputeIds = disputeRows.map((row) => row.id);
      if (disputeIds.length) await tx.delete(disputeEvents).where(inArray(disputeEvents.disputeId, disputeIds));
      if (disputeIds.length) await tx.delete(disputes).where(inArray(disputes.id, disputeIds));
      if (measurementIds.length) await tx.delete(evidenceReviews).where(inArray(evidenceReviews.measurementId, measurementIds));
      await tx.delete(evidenceFiles).where(eq(evidenceFiles.participantId, request.participantId));
      if (measurementIds.length) await tx.delete(importRows).where(inArray(importRows.measurementId, measurementIds));
      await tx.delete(badgeAwards).where(eq(badgeAwards.participantId, request.participantId));
      await tx.delete(participantNotices).where(eq(participantNotices.participantId, request.participantId));
      // Roster places stay as season history; the alias anonymisation below covers them.
      const friendsDeleted = await deleteFriendshipsAndRequestsOf(tx, request.participantId);
      await tx.delete(scoreSnapshots).where(eq(scoreSnapshots.participantId, request.participantId));
      await tx.delete(measurements).where(eq(measurements.participantId, request.participantId));
      await tx.delete(scoringProfiles).where(eq(scoringProfiles.participantId, request.participantId));
      await tx.delete(session).where(eq(session.userId, profile.userId));
      await tx.delete(account).where(eq(account.userId, profile.userId));
      const [identity] = await tx.select({ email: user.email }).from(user).where(eq(user.id, profile.userId)).limit(1);
      if (identity) await tx.delete(outbox).where(eq(outbox.recipientEmail, identity.email));
      await tx.update(invitations).set({ recipientEmail: `deleted+${profile.userId}@example.invalid` }).where(eq(invitations.acceptedBy, profile.userId));
      await tx.update(roleGrants).set({ revokedBy: actorId, revokedAt: now }).where(and(eq(roleGrants.userId, profile.userId), eq(roleGrants.groupId, input.groupId), isNull(roleGrants.revokedAt)));
      await tx.update(memberships).set({ status: "removed", removedAt: now }).where(and(eq(memberships.userId, profile.userId), eq(memberships.groupId, input.groupId)));
      await tx.update(participants).set({ alias: deletedParticipantAlias(request.participantId), timeZone: "Etc/UTC", privacyPreset: "score_rank", participationStatus: "removed", photoStorageKey: null, photoMediaType: null, photoByteSize: null, photoSha256: null, photoUpdatedAt: now }).where(eq(participants.id, request.participantId));
      await tx.update(user).set({ name: "Deleted participant", email: `deleted+${profile.userId}@example.invalid`, emailVerified: false, image: null, updatedAt: now }).where(eq(user.id, profile.userId));
      const summary: ErasureSummary = { deviceConnections: connectionRows.length, wearableDailyValues: dailyValueRows.length, measurements: measurementRows.length, scoringProfiles: scoringRows.length, snapshots: snapshotRows.length, badges: badgeRows.length, disputes: disputeRows.length, evidenceFiles: fileRows.length, friendships: friendsDeleted.friendships, friendRequests: friendsDeleted.friendRequests, privateObjectsStaged: stagedDeletion.staged.length, privateObjectsMissing: stagedDeletion.missing, consentsRetained: consentRows.length, auditHistoryRetained: true };
      await tx.update(deletionRequests).set({ reason: "erasure_request_executed", executionPolicyVersion: input.policyVersion, executionCorrelationId: input.correlationId, executionSummary: summary, executedBy: actorId, executedAt: now }).where(eq(deletionRequests.id, request.id));
      const [revision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(eq(auditEvents.entityType, "deletion_request"), eq(auditEvents.entityId, request.id)));
      await tx.insert(auditEvents).values({ actorId, action: "data_deletion.executed", entityType: "deletion_request", entityId: request.id, revision: Number(revision?.value ?? 0) + 1, reason: "approved_policy_execution", correlationId: input.correlationId, metadata: { groupId: input.groupId, participantId: request.participantId, policyVersion: input.policyVersion, summary } });
      return { id: request.id, executedAt: now, summary, replayed: false as const, participantId: request.participantId, released };
    });
    committed = true;
    await finalizePrivateDeletionOperation(cleanupOperationId);
    const { released, participantId, ...outcome } = result;
    const providerRevocations: ProviderRevocation[] = [];
    for (const connection of released) {
      const revocation = await revokeAtProvider(connection, revokeDeps);
      providerRevocations.push(revocation);
      await db.transaction((tx) => recordAuditEvent(tx, {
        actorId, action: "device_connection.erasure_revoked", entityType: "device_connection", entityId: connection.id, reason: "approved_policy_execution",
        correlationId: input.correlationId, metadata: { groupId: input.groupId, participantId, provider: connection.provider, revocation },
      }));
    }
    return { ...outcome, providerRevocations };
  } catch (error) {
    if (stagedDeletion && !committed) await rollbackStagedPrivateDeletion(stagedDeletion);
    throw error;
  }
}
