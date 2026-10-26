import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { createReviewManifest, sanitizeCalculationTrace } from "@/domain/exports/review-bundle";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { auditEvents, calculationRuns, participants, publications, scoreSnapshots, scoringConfigs, seasons } from "@/server/db/schema";

export class ReviewExportError extends Error {
  constructor(readonly code: "season_not_found") {
    super(code);
    this.name = "ReviewExportError";
  }
}

export async function exportSeasonReview(actorId: string, input: {
  groupId: string;
  seasonId: string;
  correlationId: string;
}, now = new Date()) {
  await requireActorGroupAction(actorId, input.groupId, "export_review");
  const [season] = await db.select({
    id: seasons.id,
    name: seasons.name,
    mode: seasons.mode,
    state: seasons.state,
    startsOn: seasons.startsOn,
    endsOn: seasons.endsOn,
    baselineStartsOn: seasons.baselineStartsOn,
    baselineEndsOn: seasons.baselineEndsOn,
    endpointStartsOn: seasons.endpointStartsOn,
    endpointEndsOn: seasons.endpointEndsOn,
    activatedAt: seasons.activatedAt,
    endedAt: seasons.endedAt,
    currentPublicationId: seasons.currentPublicationId,
    configId: scoringConfigs.id,
    configVersion: scoringConfigs.version,
    configState: scoringConfigs.state,
    configRules: scoringConfigs.rules,
    configRationale: scoringConfigs.rationale,
    configContentHash: scoringConfigs.contentHash,
    configApprovals: scoringConfigs.approvals,
    configFrozenAt: scoringConfigs.frozenAt,
    configEffectiveFrom: scoringConfigs.effectiveFrom,
  }).from(seasons).innerJoin(scoringConfigs, eq(scoringConfigs.id, seasons.configId)).where(and(
    eq(seasons.id, input.seasonId), eq(seasons.groupId, input.groupId),
  )).limit(1);
  if (!season) throw new ReviewExportError("season_not_found");

  const runs = await db.select().from(calculationRuns).where(eq(calculationRuns.seasonId, season.id)).orderBy(asc(calculationRuns.createdAt));
  const runIds = runs.map((run) => run.id);
  const [publicationRows, snapshotRows, auditRows] = await Promise.all([
    db.select().from(publications).where(eq(publications.seasonId, season.id)).orderBy(asc(publications.sequence)),
    runIds.length ? db.select({
      id: scoreSnapshots.id,
      runId: scoreSnapshots.runId,
      participantId: scoreSnapshots.participantId,
      alias: participants.alias,
      trace: scoreSnapshots.trace,
      healthScore: scoreSnapshots.healthScore,
      improvementScore: scoreSnapshots.improvementScore,
      overallScore: scoreSnapshots.overallScore,
      healthRank: scoreSnapshots.healthRank,
      improvementRank: scoreSnapshots.improvementRank,
      overallRank: scoreSnapshots.overallRank,
      eligibility: scoreSnapshots.eligibility,
      reasonCodes: scoreSnapshots.reasonCodes,
      createdAt: scoreSnapshots.createdAt,
    }).from(scoreSnapshots).innerJoin(participants, eq(participants.id, scoreSnapshots.participantId))
      .where(inArray(scoreSnapshots.runId, runIds)).orderBy(asc(scoreSnapshots.runId), asc(scoreSnapshots.participantId)) : Promise.resolve([]),
    db.select({
      id: auditEvents.id,
      actorId: auditEvents.actorId,
      serviceIdentity: auditEvents.serviceIdentity,
      action: auditEvents.action,
      entityType: auditEvents.entityType,
      entityId: auditEvents.entityId,
      revision: auditEvents.revision,
      reason: auditEvents.reason,
      correlationId: auditEvents.correlationId,
      metadata: auditEvents.metadata,
      createdAt: auditEvents.createdAt,
    }).from(auditEvents).where(sql`${auditEvents.metadata}->>'groupId' = ${input.groupId}`).orderBy(asc(auditEvents.createdAt), asc(auditEvents.id)),
  ]);

  const payload = {
    formatVersion: "season-review-v1",
    generatedAt: now.toISOString(),
    groupId: input.groupId,
    season: {
      id: season.id, name: season.name, mode: season.mode, state: season.state,
      startsOn: season.startsOn, endsOn: season.endsOn,
      baselineStartsOn: season.baselineStartsOn, baselineEndsOn: season.baselineEndsOn,
      endpointStartsOn: season.endpointStartsOn, endpointEndsOn: season.endpointEndsOn,
      activatedAt: season.activatedAt?.toISOString() ?? null,
      endedAt: season.endedAt?.toISOString() ?? null,
      currentPublicationId: season.currentPublicationId,
    },
    configuration: {
      id: season.configId, version: season.configVersion, state: season.configState,
      rules: season.configRules, rationale: season.configRationale,
      contentHash: season.configContentHash, approvals: season.configApprovals,
      frozenAt: season.configFrozenAt?.toISOString() ?? null,
      effectiveFrom: season.configEffectiveFrom?.toISOString() ?? null,
    },
    calculationRuns: runs.map((run) => ({
      id: run.id, state: run.state, inputManifest: run.inputManifest, inputHash: run.inputHash,
      configVersion: run.configVersion, referenceVersion: run.referenceVersion, engineVersion: run.engineVersion,
      cutoffAt: run.cutoffAt.toISOString(), idempotencyKey: run.idempotencyKey,
      createdAt: run.createdAt.toISOString(), completedAt: run.completedAt?.toISOString() ?? null,
    })),
    publications: publicationRows.map((publication) => ({
      id: publication.id, runId: publication.runId, sequence: publication.sequence, state: publication.state,
      manifest: publication.manifest, manifestHash: publication.manifestHash, reason: publication.reason,
      publishedBy: publication.publishedBy, publishedAt: publication.publishedAt.toISOString(),
      supersedesId: publication.supersedesId, unpublishedBy: publication.unpublishedBy,
      unpublishedAt: publication.unpublishedAt?.toISOString() ?? null, unpublishReason: publication.unpublishReason,
    })),
    snapshots: snapshotRows.map((snapshot) => ({
      id: snapshot.id, runId: snapshot.runId, participantId: snapshot.participantId, alias: snapshot.alias,
      calculation: sanitizeCalculationTrace(snapshot.trace),
      healthScore: snapshot.healthScore, improvementScore: snapshot.improvementScore, overallScore: snapshot.overallScore,
      healthRank: snapshot.healthRank, improvementRank: snapshot.improvementRank, overallRank: snapshot.overallRank,
      eligibility: snapshot.eligibility, reasonCodes: snapshot.reasonCodes, createdAt: snapshot.createdAt.toISOString(),
    })),
    auditEvents: auditRows.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
  };
  const manifest = createReviewManifest(payload);
  const exportId = randomUUID();
  await db.insert(auditEvents).values({
    actorId,
    action: "season_review.exported",
    entityType: "review_export",
    entityId: exportId,
    revision: 1,
    reason: "independent_review_bundle",
    correlationId: input.correlationId,
    metadata: { groupId: input.groupId, seasonId: season.id, formatVersion: payload.formatVersion, contentHash: manifest.contentHash },
  });
  return { payload, manifest };
}
