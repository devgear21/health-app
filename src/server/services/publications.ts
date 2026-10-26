import "server-only";

import { createHash } from "node:crypto";

import { and, count, eq, max } from "drizzle-orm";
import { z } from "zod";

import { publishCalculationInput, unpublishCalculationInput } from "@/contracts/seasons";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { auditEvents, calculationRuns, memberships, outbox, participants, publications, scoreSnapshots, seasons } from "@/server/db/schema";
import { env } from "@/server/env";
import { user } from "@/server/db/auth-schema";
import { publicationNotification } from "@/server/notifications/publication";

export class PublicationError extends Error {
  constructor(readonly code: "not_found" | "run_not_completed" | "run_season_mismatch" | "snapshot_set_incomplete" | "already_published" | "not_current" | "official_publication_disabled") {
    super(code);
    this.name = "PublicationError";
  }
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

export async function publishCalculation(actorId: string, rawInput: z.input<typeof publishCalculationInput>, now = new Date()) {
  const input = publishCalculationInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_publication");
  return db.transaction(async (tx) => {
    const [season] = await tx.select().from(seasons).where(and(eq(seasons.id, input.seasonId), eq(seasons.groupId, input.groupId))).for("update").limit(1);
    if (!season) throw new PublicationError("not_found");
    if (season.mode === "official" && !env.OFFICIAL_ACTIVATION_ENABLED) throw new PublicationError("official_publication_disabled");
    const [run] = await tx.select().from(calculationRuns).where(eq(calculationRuns.id, input.runId)).limit(1);
    if (!run) throw new PublicationError("not_found");
    if (run.seasonId !== season.id) throw new PublicationError("run_season_mismatch");
    if (run.state !== "completed" || !run.completedAt) throw new PublicationError("run_not_completed");
    const [priorForRun] = await tx.select({ id: publications.id }).from(publications).where(eq(publications.runId, run.id)).limit(1);
    if (priorForRun) throw new PublicationError("already_published");

    const [participantCount] = await tx.select({ value: count() }).from(participants).where(and(eq(participants.groupId, season.groupId), eq(participants.participationStatus, "active")));
    const snapshots = await tx.select({
      id: scoreSnapshots.id, participantId: scoreSnapshots.participantId, eligibility: scoreSnapshots.eligibility,
      healthScore: scoreSnapshots.healthScore, improvementScore: scoreSnapshots.improvementScore, overallScore: scoreSnapshots.overallScore,
      healthRank: scoreSnapshots.healthRank, improvementRank: scoreSnapshots.improvementRank, overallRank: scoreSnapshots.overallRank,
      reasonCodes: scoreSnapshots.reasonCodes, createdAt: scoreSnapshots.createdAt,
    }).from(scoreSnapshots).where(eq(scoreSnapshots.runId, run.id)).orderBy(scoreSnapshots.participantId);
    if (snapshots.length !== Number(participantCount?.value ?? 0)) throw new PublicationError("snapshot_set_incomplete");

    const manifest = {
      schemaVersion: 1,
      seasonId: season.id,
      runId: run.id,
      mode: season.mode,
      cutoffAt: run.cutoffAt.toISOString(),
      completedAt: run.completedAt.toISOString(),
      configVersion: run.configVersion,
      referenceVersion: run.referenceVersion,
      engineVersion: run.engineVersion,
      snapshots: snapshots.map((snapshot) => ({ ...snapshot, createdAt: snapshot.createdAt.toISOString() })),
    };
    const manifestHash = createHash("sha256").update(canonicalJson(manifest)).digest("hex");
    const [lastSequence] = await tx.select({ value: max(publications.sequence) }).from(publications).where(eq(publications.seasonId, season.id));
    const sequence = Number(lastSequence?.value ?? 0) + 1;
    const priorId = season.currentPublicationId;
    if (priorId) {
      const [prior] = await tx.select({ state: publications.state }).from(publications).where(and(eq(publications.id, priorId), eq(publications.seasonId, season.id))).for("update").limit(1);
      if (!prior || prior.state !== "published") throw new PublicationError("not_current");
    }
    const [created] = await tx.insert(publications).values({
      seasonId: season.id, runId: run.id, sequence, manifest, manifestHash, reason: input.reason,
      publishedBy: actorId, publishedAt: now, supersedesId: priorId,
    }).returning({ id: publications.id });
    if (!created) throw new Error("Publication insert returned no row");
    if (priorId) {
      await tx.update(publications).set({ state: "superseded" }).where(eq(publications.id, priorId));
      await tx.insert(auditEvents).values({ actorId, action: "publication.superseded", entityType: "publication", entityId: priorId, revision: 2, reason: input.reason, correlationId: input.correlationId, metadata: { seasonId: season.id, replacementPublicationId: created.id } });
    }
    await tx.update(seasons).set({ currentPublicationId: created.id }).where(eq(seasons.id, season.id));
    const recipients=await tx.select({participantId:participants.id,email:user.email}).from(participants).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).innerJoin(user,eq(user.id,participants.userId)).where(and(eq(participants.groupId,season.groupId),eq(participants.participationStatus,"active"),eq(memberships.status,"active")));
    const notification=publicationNotification(priorId?"replaced":"published",season.name);
    if(recipients.length)await tx.insert(outbox).values(recipients.map(recipient=>({type:"season_publication",recipientEmail:recipient.email,subject:notification.subject,textBody:notification.textBody,deduplicationKey:`publication:${created.id}:participant:${recipient.participantId}`}))).onConflictDoNothing({target:outbox.deduplicationKey});
    await tx.insert(auditEvents).values({ actorId, action: priorId ? "publication.replacement_published" : "publication.published", entityType: "publication", entityId: created.id, revision: 1, reason: input.reason, correlationId: input.correlationId, metadata: { seasonId: season.id, runId: run.id, sequence, manifestHash, supersedesId: priorId } });
    return { id: created.id, state: "published" as const, sequence, manifestHash, supersedesId: priorId, publishedAt: now };
  });
}

export async function unpublishCalculation(actorId: string, rawInput: z.input<typeof unpublishCalculationInput>, now = new Date()) {
  const input = unpublishCalculationInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_publication");
  return db.transaction(async (tx) => {
    const [season] = await tx.select().from(seasons).where(and(eq(seasons.id, input.seasonId), eq(seasons.groupId, input.groupId))).for("update").limit(1);
    if (!season) throw new PublicationError("not_found");
    if (season.mode === "official" && !env.OFFICIAL_ACTIVATION_ENABLED) throw new PublicationError("official_publication_disabled");
    if (season.currentPublicationId !== input.publicationId) throw new PublicationError("not_current");
    const [publication] = await tx.select({ state: publications.state }).from(publications).where(and(eq(publications.id, input.publicationId), eq(publications.seasonId, season.id))).for("update").limit(1);
    if (!publication) throw new PublicationError("not_found");
    if (publication.state !== "published") throw new PublicationError("not_current");
    await tx.update(publications).set({ state: "unpublished", unpublishedBy: actorId, unpublishedAt: now, unpublishReason: input.reason }).where(eq(publications.id, input.publicationId));
    await tx.update(seasons).set({ currentPublicationId: null }).where(eq(seasons.id, season.id));
    const recipients=await tx.select({participantId:participants.id,email:user.email}).from(participants).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).innerJoin(user,eq(user.id,participants.userId)).where(and(eq(participants.groupId,season.groupId),eq(participants.participationStatus,"active"),eq(memberships.status,"active")));
    const notification=publicationNotification("unpublished",season.name);
    if(recipients.length)await tx.insert(outbox).values(recipients.map(recipient=>({type:"season_publication_withdrawn",recipientEmail:recipient.email,subject:notification.subject,textBody:notification.textBody,deduplicationKey:`publication-withdrawn:${input.publicationId}:participant:${recipient.participantId}`}))).onConflictDoNothing({target:outbox.deduplicationKey});
    await tx.insert(auditEvents).values({ actorId, action: "publication.unpublished", entityType: "publication", entityId: input.publicationId, revision: 2, reason: input.reason, correlationId: input.correlationId, metadata: { seasonId: season.id } });
    return { id: input.publicationId, state: "unpublished" as const, unpublishedAt: now };
  });
}
