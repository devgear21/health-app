import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";

import { scoringRulesInput } from "@/contracts/seasons";
import { calculationAsOf } from "@/domain/calculation/as-of";
import { calculateParticipant, type CalculationMeasurement } from "@/domain/calculation/participant";
import { deriveBadgeAwards, streakSubmissions, weeklyStreak } from "@/domain/engagement/badges";
import { countsTowardScore } from "@/domain/evidence/review-policy";
import type { ScoringConfig } from "@/domain/policies/config";
import { healthDataWithdrawnAt, type ConsentDecision, type ConsentPurpose } from "@/domain/profiles/consent";
import { ageBandOn } from "@/domain/profiles/scoring-attributes";
import { rankCompetition } from "@/domain/scoring/ranking";
import { db } from "@/server/db";
import { auditEvents, badgeAwards, calculationRuns, jobs, scoreSnapshots } from "@/server/db/schema";
import { env } from "@/server/env";
import { publishScheduledRun } from "@/server/services/publications";

const MAX_ATTEMPTS = 5;
const LEASE_MS = 5 * 60_000;

type ClaimedJob = { id: string; payload: unknown; attempts: number };
type RunRow = {
  id: string; season_id: string; cutoff_at: Date | string; config_version: string; reference_version: string;
  state: "pending" | "running" | "completed" | "failed"; group_id: string; mode: "simulation" | "official";
  ends_on: string; baseline_starts_on: string; baseline_ends_on: string; as_of: string | null;
  rules: unknown;
};
type ParticipantRow = { participant_id: string; time_zone: string; profile_version: number | null; age_band: string | null; date_of_birth: string | null; reference_category: string | null; verified_height_cm: string | null };
type MeasurementRow = {
  id: string; participant_id: string; marker: string; captured_at: Date | string; created_at: Date | string;
  normalized_payload: Record<string, unknown>; original_payload: Record<string, unknown>; original_unit: string;
  method: string; device_model: string | null; source_time_zone: string | null; intake_flags: unknown; decision: string | null; superseded: boolean;
};
type ConsentRow = { participant_id: string; purpose: ConsentPurpose; decision: ConsentDecision; occurred_at: Date | string };
type PreviousScoreRow = { participant_id:string; overall_score:string };

// Raw `db.execute` rows can carry timestamps as text rather than Date, depending on the driver's type parsers.
const toIso = (value: Date | string) => new Date(value).toISOString();
const dayAfter = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

function asConfig(run: RunRow, rules: ReturnType<typeof scoringRulesInput.parse>): ScoringConfig {
  return {
    version: run.config_version,
    state: "frozen",
    activation: rules.activation,
    approvalsComplete: rules.activation === "official",
    weights: rules.weights,
    activeMarkers: rules.activeMarkers,
    minimumMarkers: rules.minimumMarkers,
    requiredMarkers: rules.requiredMarkers,
    healthShare: rules.healthShare,
    improvementShare: rules.improvementShare,
    progressMode: rules.progressMode,
    progressGap: rules.progressGap,
    maintenanceCredit: rules.maintenanceCredit,
  };
}

function normalizedUnit(marker: string): string {
  return ({ vo2_max: "ml/kg/min", waist_circumference: "cm", hba1c: "%", resting_heart_rate: "bpm", body_fat: "%", sleep: "hours" } as Record<string, string>)[marker] ?? "unknown";
}

function rankMap(rows: Array<{ participantId: string; score: string | null }>): Map<string, number> {
  return new Map(rankCompetition(rows.filter((row): row is { participantId: string; score: string } => row.score !== null)).map((row) => [row.participantId, row.rank]));
}

export async function executeCalculationRun(runId: string, now = new Date()): Promise<void> {
  const runResult = await db.execute<RunRow>(sql`
    select cr.id, cr.season_id, cr.cutoff_at, cr.config_version, cr.reference_version, cr.state,
      s.group_id, s.mode, s.ends_on, s.baseline_starts_on, s.baseline_ends_on,
      cr.input_manifest->>'asOf' as_of, sc.rules
    from calculation_runs cr
    join seasons s on s.id = cr.season_id
    join scoring_configs sc on sc.id = s.config_id
    where cr.id = ${runId}::uuid
  `);
  const run = runResult.rows[0];
  if (!run) throw new Error("calculation_run_not_found");
  if (run.state === "completed") return;
  const rules = scoringRulesInput.parse(run.rules);
  if (run.mode === "official" && !env.OFFICIAL_ACTIVATION_ENABLED) throw new Error("official_calculation_disabled");
  await db.update(calculationRuns).set({ state: "running" }).where(and(eq(calculationRuns.id, run.id), eq(calculationRuns.state, "pending")));

  // The scoring profile in effect when the baseline window closes, so participants who join during that window can still be ranked.
  const profileAt = new Date(`${dayAfter(run.baseline_ends_on)}T00:00:00Z`);
  const participantResult = await db.execute<ParticipantRow>(sql`
    select p.id participant_id, p.time_zone, sp.version profile_version, sp.age_band, sp.date_of_birth, sp.reference_category, sp.verified_height_cm
    from participants p
    left join lateral (
      select version, age_band, date_of_birth, reference_category, verified_height_cm
      from scoring_profiles
      where participant_id = p.id
        and effective_from <= ${profileAt}
        and (effective_to is null or effective_to > ${profileAt})
      order by effective_from desc, version desc limit 1
    ) sp on true
    where p.group_id = ${run.group_id}::uuid and p.participation_status = 'active'
    order by p.id
  `);
  const measurementResult = await db.execute<MeasurementRow>(sql`
    select m.id, m.participant_id, m.marker, m.captured_at, m.created_at, m.normalized_payload,
      m.original_payload, m.original_unit, m.method, m.device_model, m.source_time_zone, m.intake_flags,
      review.decision, exists(select 1 from measurements successor where successor.supersedes_id = m.id) superseded
    from measurements m
    join participants p on p.id = m.participant_id
    left join lateral (
      select er.decision from evidence_reviews er where er.measurement_id = m.id
      order by er.created_at desc, er.id desc limit 1
    ) review on true
    where p.group_id = ${run.group_id}::uuid
      and m.created_at <= ${run.cutoff_at} and m.captured_at <= ${run.cutoff_at}
    order by m.participant_id, m.captured_at, m.id
  `);
  const consentResult = await db.execute<ConsentRow>(sql`
    select ce.participant_id, ce.purpose, ce.decision, ce.occurred_at
    from consent_events ce join participants p on p.id = ce.participant_id
    where p.group_id = ${run.group_id}::uuid and ce.purpose = 'health_data_processing' and ce.occurred_at <= ${run.cutoff_at}
  `);
  const previousScoreResult = await db.execute<PreviousScoreRow>(sql`
    select ss.participant_id, ss.overall_score
    from score_snapshots ss join calculation_runs prior on prior.id = ss.run_id
    join publications prior_publication on prior_publication.run_id = prior.id
    where prior.season_id = ${run.season_id}::uuid and prior.id <> ${run.id}::uuid
      and prior.state = 'completed' and ss.eligibility = 'eligible' and ss.overall_score is not null
  `);

  const config = asConfig(run, rules);
  // The as-of date is fixed when the run is requested; runs queued before it was recorded derive it the same way.
  const asOf = run.as_of ?? calculationAsOf({ cutoffAt: new Date(run.cutoff_at), seasonEndsOn: String(run.ends_on) });
  const calculations = participantResult.rows.map((participant) => {
    const validCategory = participant.reference_category === "Male" || participant.reference_category === "Female";
    const profile = participant.profile_version !== null && participant.age_band && validCategory && participant.verified_height_cm ? {
      profileVersion: String(participant.profile_version), ageBand: participant.date_of_birth ? ageBandOn(String(participant.date_of_birth).slice(0, 10), run.baseline_starts_on) : participant.age_band,
      referenceCategory: participant.reference_category as "Male" | "Female", verifiedHeightCm: participant.verified_height_cm,
      heightVersion: String(participant.profile_version), referenceVersion: run.reference_version,
    } : null;
    const rows = measurementResult.rows.filter((measurement) => measurement.participant_id === participant.participant_id);
    const measurements: CalculationMeasurement[] = rows.map((measurement) => ({
      id: measurement.id, marker: measurement.marker, capturedAt: toIso(measurement.captured_at), submittedAt: toIso(measurement.created_at),
      normalizedPayload: measurement.normalized_payload, originalPayload: measurement.original_payload,
      normalizedUnit: normalizedUnit(measurement.marker), method: measurement.method,
      deviceModel: measurement.device_model ?? undefined, sourceTimeZone: measurement.source_time_zone ?? undefined,
      reviewEligible: countsTowardScore({ latestDecision: measurement.decision, flags: Array.isArray(measurement.intake_flags) ? measurement.intake_flags.map(String) : [] }), superseded: measurement.superseded,
    }));
    const calculation = calculateParticipant({
      participantId: participant.participant_id, config, referenceVersion: run.reference_version, profile,
      evidencePolicy: { sleepMode: rules.evidencePolicy.sleepMode }, evidenceRules: rules.evidenceRules, healthyBands: rules.healthyBands,
      measurements,
      healthDataWithdrawn: healthDataWithdrawnAt(consentResult.rows.filter((event) => event.participant_id === participant.participant_id).map((event) => ({ purpose: event.purpose, decision: event.decision, occurredAt: new Date(event.occurred_at) })), new Date(run.cutoff_at)),
      baselineWindow: { start: `${run.baseline_starts_on}T00:00:00Z`, endExclusive: `${dayAfter(run.baseline_ends_on)}T00:00:00Z` },
      asOf,
    });
    const streakWeeks = weeklyStreak({ submittedAt: streakSubmissions(rows.map((row) => ({ submittedAt: toIso(row.created_at), reviewDecision: row.decision, superseded: row.superseded }))), timeZone: participant.time_zone, asOf: toIso(run.cutoff_at) });
    return { participantId: participant.participant_id, calculation, streakWeeks };
  });

  const healthRanks = rankMap(calculations.map(({ participantId, calculation }) => ({ participantId, score: calculation.trace.healthScore })));
  const improvementRanks = rankMap(calculations.map(({ participantId, calculation }) => ({ participantId, score: calculation.trace.improvementScore })));
  const overallRanks = rankMap(calculations.map(({ participantId, calculation }) => ({ participantId, score: calculation.trace.overallScore })));
  const awards = calculations.flatMap(({ participantId, calculation, streakWeeks }) => deriveBadgeAwards({
    trace: calculation.trace,
    policy: rules.badgePolicy,
    streakWeeks,
    previousOverallScores: previousScoreResult.rows.filter((row) => row.participant_id === participantId).map((row) => row.overall_score),
  }).map((award) => ({ participantId, award })));

  await db.transaction(async (tx) => {
    const [locked] = await tx.select({ state: calculationRuns.state }).from(calculationRuns).where(eq(calculationRuns.id, run.id)).for("update").limit(1);
    if (locked?.state === "completed") return;
    if (calculations.length) await tx.insert(scoreSnapshots).values(calculations.map(({ participantId, calculation }) => ({
      runId: run.id, participantId, trace: { ...calculation.trace, evidence: { baseline: calculation.baseline, current: calculation.current } },
      healthScore: calculation.trace.healthScore, improvementScore: calculation.trace.improvementScore, overallScore: calculation.trace.overallScore,
      healthRank: healthRanks.get(participantId), improvementRank: improvementRanks.get(participantId), overallRank: overallRanks.get(participantId),
      eligibility: calculation.trace.status === "eligible" ? "eligible" as const : "provisional" as const,
      reasonCodes: calculation.trace.reasons,
    }))).onConflictDoNothing({ target: [scoreSnapshots.runId, scoreSnapshots.participantId] });
    if (awards.length) await tx.insert(badgeAwards).values(awards.map(({ participantId, award }) => ({
      runId: run.id, participantId, badgeKey: award.badgeKey, marker: award.marker,
      title: award.title, explanation: award.explanation, criteriaVersion: award.criteriaVersion, awardedAt: now,
    }))).onConflictDoNothing({ target: [badgeAwards.runId, badgeAwards.participantId, badgeAwards.badgeKey, badgeAwards.marker] });
    await tx.update(calculationRuns).set({ state: "completed", completedAt: now }).where(eq(calculationRuns.id, run.id));
    await tx.insert(auditEvents).values({ serviceIdentity: "calculation-worker", action: "calculation.completed", entityType: "calculation_run", entityId: run.id, revision: 1, reason: "deterministic_calculation_completed", correlationId: randomUUID(), metadata: { seasonId: run.season_id, participantCount: calculations.length, eligibleCount: calculations.filter(({ calculation }) => calculation.trace.status === "eligible").length, badgeAwardCount: awards.length } }).onConflictDoNothing();
  });
}

export function retryDelayMs(attempt: number): number {
  return Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.max(0, attempt - 1));
}

export async function runCalculationOnce(options: { now?: Date; leaseOwner?: string } = {}): Promise<"idle" | "completed" | "retry_scheduled" | "failed"> {
  const now = options.now ?? new Date();
  const leaseOwner = options.leaseOwner ?? randomUUID();
  const leasedUntil = new Date(now.getTime() + LEASE_MS);
  const claimed = await db.execute<ClaimedJob>(sql`
    with candidate as (
      select id from jobs
      where type = 'season_calculation' and state = 'pending' and available_at <= ${now}
        and (leased_until is null or leased_until <= ${now})
      order by created_at, id limit 1 for update skip locked
    )
    update jobs set lease_owner = ${leaseOwner}::uuid, leased_until = ${leasedUntil}, attempts = jobs.attempts + 1
    from candidate where jobs.id = candidate.id
    returning jobs.id, jobs.payload, jobs.attempts
  `);
  const job = claimed.rows[0];
  if (!job) return "idle";
  const runId = job.payload && typeof job.payload === "object" && "runId" in job.payload && typeof job.payload.runId === "string" ? job.payload.runId : null;
  try {
    if (!runId) throw new Error("invalid_calculation_job_payload");
    await executeCalculationRun(runId, now);
    // Runs the daily update queued publish themselves; admin-requested runs wait for an admin. A retry after a
    // failed publication recalculates nothing (the run is already completed) and only publishes.
    await publishScheduledRun(runId, now);
    await db.update(jobs).set({ state: "completed", leasedUntil: null, leaseOwner: null, lastErrorCode: null }).where(and(eq(jobs.id, job.id), eq(jobs.leaseOwner, leaseOwner)));
    return "completed";
  } catch (error) {
    const terminal = job.attempts >= MAX_ATTEMPTS;
    const errorCode = error instanceof Error && (error.message === "calculation_run_not_found" || error.message === "invalid_calculation_job_payload" || error.message === "official_calculation_disabled") ? error.message : "calculation_failed";
    await db.update(jobs).set({ state: terminal ? "failed" : "pending", availableAt: terminal ? now : new Date(now.getTime() + retryDelayMs(job.attempts)), leasedUntil: null, leaseOwner: null, lastErrorCode: errorCode }).where(and(eq(jobs.id, job.id), eq(jobs.leaseOwner, leaseOwner)));
    if (runId) await db.update(calculationRuns).set({ state: terminal ? "failed" : "pending" }).where(and(eq(calculationRuns.id, runId), eq(calculationRuns.state, "running")));
    return terminal ? "failed" : "retry_scheduled";
  }
}
