import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { and, eq, max, sql } from "drizzle-orm";
import { z } from "zod";

import { publishCalculationInput, unpublishCalculationInput } from "@/contracts/seasons";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db, type Tx } from "@/server/db";
import { competesIn } from "@/server/db/competing";
import { auditEvents, calculationRuns, outbox, participants, publications, scoreSnapshots, seasons } from "@/server/db/schema";
import { env } from "@/server/env";
import { user } from "@/server/db/auth-schema";
import { publicationNotification } from "@/server/notifications/publication";
import { publicationEmail, scheduledPublishingPaused } from "@/domain/scheduling/standings";
import type { ScheduledRunKind } from "@/domain/scheduling/whats-due";
import { DAILY_UPDATE_SERVICE, type Initiator } from "./initiator";

export class PublicationError extends Error {
  constructor(readonly code: "not_found" | "run_not_completed" | "run_season_mismatch" | "snapshot_set_incomplete" | "already_published" | "not_current" | "official_publication_disabled" | "scheduled_publishing_paused") {
    super(code);
    this.name = "PublicationError";
  }
}

/** How many participants a completed run scored, as the worker recorded on its `calculation.completed` audit event; null if it recorded none. */
async function scoredParticipantCount(tx: Tx, runId: string): Promise<number | null> {
  const [completed] = await tx.select({ value: sql<string | null>`${auditEvents.metadata}->>'participantCount'` }).from(auditEvents)
    .where(and(eq(auditEvents.entityType, "calculation_run"), eq(auditEvents.entityId, runId), eq(auditEvents.action, "calculation.completed"))).limit(1);
  return completed?.value == null ? null : Number(completed.value);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}


export async function publishCalculation(actorId: string, rawInput: z.input<typeof publishCalculationInput>, now = new Date()) {
  const input = publishCalculationInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_publication");
  return publishRun({ ...input, publisher: { actorId } }, now);
}

/** The schedule a run was queued under by the daily update, or null for a run an admin requested. */
function runSchedule(inputManifest: unknown): ScheduledRunKind | null {
  const schedule = inputManifest && typeof inputManifest === "object" ? (inputManifest as { schedule?: { kind?: unknown } }).schedule : undefined;
  return schedule?.kind === "daily" || schedule?.kind === "final" ? schedule.kind : null;
}

/**
 * Publishes a completed run the daily update queued. Runs an admin requested are left for the admin to publish.
 * Returns whether the run is now published, so a retried job treats an earlier publication as done.
 */
export async function publishScheduledRun(runId: string, now = new Date()): Promise<"published" | "already_published" | "not_scheduled" | "paused"> {
  const [run] = await db.select({ seasonId: calculationRuns.seasonId, inputManifest: calculationRuns.inputManifest, groupId: seasons.groupId })
    .from(calculationRuns).innerJoin(seasons, eq(seasons.id, calculationRuns.seasonId)).where(eq(calculationRuns.id, runId)).limit(1);
  if (!run) throw new PublicationError("not_found");
  const schedule = runSchedule(run.inputManifest);
  if (!schedule) return "not_scheduled";
  try {
    await publishRun({ groupId: run.groupId, seasonId: run.seasonId, runId, reason: schedule === "final" ? "Final standings for the season's last day" : "Daily live standings update", correlationId: randomUUID(), publisher: { serviceIdentity: DAILY_UPDATE_SERVICE } }, now);
    return "published";
  } catch (error) {
    if (error instanceof PublicationError && error.code === "already_published") return "already_published";
    if (error instanceof PublicationError && error.code === "scheduled_publishing_paused") return "paused";
    throw error;
  }
}

async function publishRun(input: { groupId: string; seasonId: string; runId: string; reason: string; correlationId: string; publisher: Initiator }, now: Date) {
  const publishedBy = "actorId" in input.publisher ? { publishedBy: input.publisher.actorId } : { publishedByService: input.publisher.serviceIdentity };
  return db.transaction(async (tx) => {
    const [season] = await tx.select().from(seasons).where(and(eq(seasons.id, input.seasonId), eq(seasons.groupId, input.groupId))).for("update").limit(1);
    if (!season) throw new PublicationError("not_found");
    if (season.mode === "official" && !env.OFFICIAL_ACTIVATION_ENABLED) throw new PublicationError("official_publication_disabled");
    if ("serviceIdentity" in input.publisher) {
      const history = await tx.select({ sequence: publications.sequence, state: publications.state }).from(publications).where(eq(publications.seasonId, season.id));
      if (scheduledPublishingPaused(history)) throw new PublicationError("scheduled_publishing_paused");
    }
    const [run] = await tx.select().from(calculationRuns).where(eq(calculationRuns.id, input.runId)).limit(1);
    if (!run) throw new PublicationError("not_found");
    if (run.seasonId !== season.id) throw new PublicationError("run_season_mismatch");
    if (run.state !== "completed" || !run.completedAt) throw new PublicationError("run_not_completed");
    const [priorForRun] = await tx.select({ id: publications.id }).from(publications).where(eq(publications.runId, run.id)).limit(1);
    if (priorForRun) throw new PublicationError("already_published");

    // Compared with how many participants the run scored, not who competes now: the roster can change between calculation and publication.
    const scoredCount = await scoredParticipantCount(tx, run.id);
    const snapshots = await tx.select({
      id: scoreSnapshots.id, participantId: scoreSnapshots.participantId, eligibility: scoreSnapshots.eligibility,
      healthScore: scoreSnapshots.healthScore, improvementScore: scoreSnapshots.improvementScore, overallScore: scoreSnapshots.overallScore,
      healthRank: scoreSnapshots.healthRank, improvementRank: scoreSnapshots.improvementRank, overallRank: scoreSnapshots.overallRank,
      reasonCodes: scoreSnapshots.reasonCodes, createdAt: scoreSnapshots.createdAt,
    }).from(scoreSnapshots).where(eq(scoreSnapshots.runId, run.id)).orderBy(scoreSnapshots.participantId);
    if (scoredCount === null || snapshots.length !== scoredCount) throw new PublicationError("snapshot_set_incomplete");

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
      ...publishedBy, publishedAt: now, supersedesId: priorId,
    }).returning({ id: publications.id });
    if (!created) throw new Error("Publication insert returned no row");
    if (priorId) {
      await tx.update(publications).set({ state: "superseded" }).where(eq(publications.id, priorId));
      await tx.insert(auditEvents).values({ ...input.publisher, action: "publication.superseded", entityType: "publication", entityId: priorId, revision: 2, reason: input.reason, correlationId: input.correlationId, metadata: { seasonId: season.id, replacementPublicationId: created.id } });
    }
    await tx.update(seasons).set({ currentPublicationId: created.id }).where(eq(seasons.id, season.id));
    const email = publicationEmail({ schedule: runSchedule(run.inputManifest), replacesEarlier: priorId !== null });
    const recipients=email?await tx.select({participantId:participants.id,email:user.email}).from(participants).innerJoin(user,eq(user.id,participants.userId)).where(and(eq(participants.groupId,season.groupId),competesIn(season.id,participants.id))):[];
    const notification=publicationNotification(email??"published",season.name);
    if(recipients.length)await tx.insert(outbox).values(recipients.map(recipient=>({type:"season_publication",recipientEmail:recipient.email,subject:notification.subject,textBody:notification.textBody,deduplicationKey:`publication:${created.id}:participant:${recipient.participantId}`}))).onConflictDoNothing({target:outbox.deduplicationKey});
    await tx.insert(auditEvents).values({ ...input.publisher, action: priorId ? "publication.replacement_published" : "publication.published", entityType: "publication", entityId: created.id, revision: 1, reason: input.reason, correlationId: input.correlationId, metadata: { seasonId: season.id, runId: run.id, sequence, manifestHash, supersedesId: priorId } });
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
    const recipients=await tx.select({participantId:participants.id,email:user.email}).from(participants).innerJoin(user,eq(user.id,participants.userId)).where(and(eq(participants.groupId,season.groupId),competesIn(season.id,participants.id)));
    const notification=publicationNotification("unpublished",season.name);
    if(recipients.length)await tx.insert(outbox).values(recipients.map(recipient=>({type:"season_publication_withdrawn",recipientEmail:recipient.email,subject:notification.subject,textBody:notification.textBody,deduplicationKey:`publication-withdrawn:${input.publicationId}:participant:${recipient.participantId}`}))).onConflictDoNothing({target:outbox.deduplicationKey});
    await tx.insert(auditEvents).values({ actorId, action: "publication.unpublished", entityType: "publication", entityId: input.publicationId, revision: 2, reason: input.reason, correlationId: input.correlationId, metadata: { seasonId: season.id } });
    return { id: input.publicationId, state: "unpublished" as const, unpublishedAt: now };
  });
}
