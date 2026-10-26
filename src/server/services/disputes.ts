import "server-only";

import { and, eq, inArray, isNull, max } from "drizzle-orm";
import { z } from "zod";

import { createDisputeInput, respondToDisputeInput } from "@/contracts/disputes";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { AccessError } from "@/server/auth/session-authorization";
import { db } from "@/server/db";
import { auditEvents, disputeEvents, disputes, measurements, memberships, participants, roleGrants } from "@/server/db/schema";

export class DisputeError extends Error {
  constructor(readonly code: "profile_not_found" | "inactive_membership" | "invalid_measurement" | "not_found" | "already_resolved") {
    super(code);
    this.name = "DisputeError";
  }
}

export async function createOwnDispute(userId: string, rawInput: z.input<typeof createDisputeInput>) {
  const input = createDisputeInput.parse(rawInput);
  return db.transaction(async (tx) => {
    const [profile] = await tx.select({ id: participants.id, groupId: participants.groupId, status: memberships.status })
      .from(participants).innerJoin(memberships, and(
        eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId),
      )).where(eq(participants.userId, userId)).for("update").limit(1);
    if (!profile) throw new DisputeError("profile_not_found");
    if (profile.status !== "active") throw new DisputeError("inactive_membership");
    if (input.measurementId) {
      const [measurement] = await tx.select({ id: measurements.id }).from(measurements).where(and(
        eq(measurements.id, input.measurementId), eq(measurements.participantId, profile.id),
      )).limit(1);
      if (!measurement) throw new DisputeError("invalid_measurement");
    }
    const [created] = await tx.insert(disputes).values({
      groupId: profile.groupId,
      participantId: profile.id,
      measurementId: input.measurementId,
      kind: input.kind,
      subject: input.subject,
      description: input.description,
      createdBy: userId,
    }).returning({ id: disputes.id, createdAt: disputes.createdAt });
    if (!created) throw new Error("Dispute insert returned no row");
    await tx.insert(disputeEvents).values({ disputeId: created.id, actorId: userId, action: "submitted", message: input.description });
    await tx.insert(auditEvents).values({
      actorId: userId,
      action: "dispute.submitted",
      entityType: "dispute",
      entityId: created.id,
      revision: 1,
      reason: input.subject,
      correlationId: input.correlationId,
      metadata: { groupId: profile.groupId, participantId: profile.id, measurementId: input.measurementId ?? null, kind: input.kind },
    });
    return { id: created.id, state: "open" as const, createdAt: created.createdAt };
  });
}

export async function respondToDispute(actorId: string, rawInput: z.input<typeof respondToDisputeInput>, now = new Date()) {
  const input = respondToDisputeInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_disputes");
  return db.transaction(async (tx) => {
    const [membership] = await tx.select({ status: memberships.status }).from(memberships).where(and(
      eq(memberships.groupId, input.groupId), eq(memberships.userId, actorId),
    )).for("update").limit(1);
    const [grant] = await tx.select({ id: roleGrants.id }).from(roleGrants).where(and(
      eq(roleGrants.groupId, input.groupId), eq(roleGrants.userId, actorId),
      inArray(roleGrants.role, ["reviewer", "competition_admin"]), isNull(roleGrants.revokedAt),
    )).for("update").limit(1);
    if (membership?.status !== "active" || !grant) throw new AccessError("forbidden");
    const [dispute] = await tx.select({ id: disputes.id, participantId: disputes.participantId, state: disputes.state })
      .from(disputes).where(and(eq(disputes.id, input.disputeId), eq(disputes.groupId, input.groupId)))
      .for("update").limit(1);
    if (!dispute) throw new DisputeError("not_found");
    if (dispute.state === "resolved") throw new DisputeError("already_resolved");
    await tx.insert(disputeEvents).values({ disputeId: dispute.id, actorId, action: input.action, message: input.message });
    await tx.update(disputes).set({
      state: input.action,
      resolvedAt: input.action === "resolved" ? now : null,
    }).where(eq(disputes.id, dispute.id));
    const [revision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(
      eq(auditEvents.entityType, "dispute"), eq(auditEvents.entityId, dispute.id),
    ));
    await tx.insert(auditEvents).values({
      actorId,
      action: `dispute.${input.action}`,
      entityType: "dispute",
      entityId: dispute.id,
      revision: Number(revision?.value ?? 0) + 1,
      reason: input.message,
      correlationId: input.correlationId,
      metadata: { groupId: input.groupId, participantId: dispute.participantId },
    });
    return { id: dispute.id, state: input.action, resolvedAt: input.action === "resolved" ? now : null };
  });
}
