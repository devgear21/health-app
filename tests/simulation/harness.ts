// Drives a Simulation season through the real services against PostgreSQL.
// Group, users and role grants are set up with SQL (like tests/integration); everything a
// participant, reviewer or admin does goes through the service layer.
import { randomUUID } from "node:crypto";

import pg from "pg";

import type { ResultRow } from "./invariants";
import { SEASON, readingsFor, type Persona } from "../../scripts/synthetic-population";

export { draftRules, type Rules } from "./harness-rules";
import type { Rules } from "./harness-rules";

export type Member = { persona: Persona; userId: string; participantId: string };
export type SeededPopulation = {
  groupId: string; adminId: string; reviewerId: string; members: Member[];
  // measurement ids by tag, for scenario assertions
  tagged: { wrongVo2?: string; correctedVo2?: string; disputed?: string; rejected?: string };
};

export function openPool() {
  return new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL!, max: 4 });
}

const PROFILE_RECORDED_AT = new Date("2026-12-01T00:00:00Z");
const LATE_PROFILE_AT = new Date("2027-01-20T00:00:00Z");
const CONSENT_AT = new Date("2026-12-01T00:00:00Z");
const WITHDRAWN_AT = new Date("2027-03-31T12:00:00Z");

export async function seedPopulation(pool: pg.Pool, label: string, personas: Persona[]): Promise<SeededPopulation> {
  const { createScoringProfile } = await import("@/server/services/scoring-profiles");
  const { recordOwnConsent } = await import("@/server/services/profile-settings");
  const { submitOwnMeasurement } = await import("@/server/services/submit-measurement");
  const { recordEvidenceReview } = await import("@/server/services/review-evidence");
  const { createOwnDispute } = await import("@/server/services/disputes");

  const groupId = randomUUID();
  const adminId = randomUUID();
  const reviewerId = randomUUID();
  await pool.query(`insert into groups (id,name,policy_version) values ($1,$2,'draft-simulation')`, [groupId, `Simulation ${label}`]);
  await pool.query(`insert into "user" (id,name,email,email_verified) values ($1,'Simulation Admin',$2,true),($3,'Simulation Reviewer',$4,true)`,
    [adminId, `sim-admin-${groupId}@example.invalid`, reviewerId, `sim-reviewer-${groupId}@example.invalid`]);
  await pool.query(`insert into memberships (group_id,user_id) values ($1,$2),($1,$3)`, [groupId, adminId, reviewerId]);
  await pool.query(`insert into role_grants (group_id,user_id,role,granted_by) values ($1,$2,'competition_admin',$2),($1,$2,'product_owner',$2),($1,$3,'reviewer',$2)`, [groupId, adminId, reviewerId]);

  const members: Member[] = [];
  const tagged: SeededPopulation["tagged"] = {};
  for (const persona of personas) {
    const userId = randomUUID();
    const participantId = randomUUID();
    await pool.query(`insert into "user" (id,name,email,email_verified) values ($1,$2,$3,true)`, [userId, `Sim ${persona.key}`, `sim-${persona.key}-${groupId}@example.invalid`]);
    await pool.query(`insert into memberships (group_id,user_id) values ($1,$2)`, [groupId, userId]);
    await pool.query(`insert into participants (id,group_id,user_id,alias,time_zone) values ($1,$2,$3,$4,'UTC')`, [participantId, groupId, userId, `Sim ${persona.key}`]);
    members.push({ persona, userId, participantId });

    if (persona.scenario !== "no_profile") {
      await createScoringProfile(reviewerId, {
        groupId, participantId, ageBand: persona.ageBand, referenceCategory: persona.category, verifiedHeightCm: persona.heightCm.toFixed(1),
        reason: "Synthetic simulation profile", correlationId: randomUUID(),
      }, persona.scenario === "late_joiner" ? LATE_PROFILE_AT : PROFILE_RECORDED_AT);
    }
    await recordOwnConsent(userId, { purpose: "participation", decision: "acknowledged" }, CONSENT_AT);
    await recordOwnConsent(userId, { purpose: "health_data_processing", decision: "granted" }, CONSENT_AT);

    for (const [index, spec] of readingsFor(persona).entries()) {
      const created = await submitOwnMeasurement(userId, {
        measurement: spec.measurement as never, capturedAt: spec.capturedAt, sourceTimeZone: "UTC",
        method: spec.method, deviceModel: spec.deviceModel, sourceEventId: `${persona.key}-${index}`, correlationId: randomUUID(),
      });
      let reviewedId = created.id;
      if (spec.tag === "wrong_vo2") {
        tagged.wrongVo2 = created.id;
        const corrected = await submitOwnMeasurement(userId, {
          measurement: { ...spec.measurement, value: String(spec.window === "baseline" ? persona.baseline.vo2 : persona.recent.vo2) } as never,
          capturedAt: spec.capturedAt, sourceTimeZone: "UTC", method: spec.method, deviceModel: spec.deviceModel,
          sourceEventId: `${persona.key}-${index}-correction`, supersedesId: created.id, correlationId: randomUUID(),
        });
        tagged.correctedVo2 = corrected.id;
        reviewedId = corrected.id;
      }
      if (spec.tag === "disputed") {
        tagged.disputed = created.id;
        await createOwnDispute(userId, { kind: "evidence_dispute", measurementId: created.id, subject: "Reading looks wrong", description: "Synthetic dispute raised during simulation run testing.", correlationId: randomUUID() });
      }
      if (spec.tag === "rejected") tagged.rejected = created.id;
      await recordEvidenceReview(reviewerId, {
        groupId, measurementId: reviewedId, decision: spec.tag === "rejected" ? "rejected" : "eligible",
        reason: spec.tag === "rejected" ? "Synthetic rejection" : "Synthetic review", correlationId: randomUUID(),
      });
    }
    if (persona.scenario === "consent_withdrawn") {
      await recordOwnConsent(userId, { purpose: "health_data_processing", decision: "withdrawn" }, WITHDRAWN_AT);
    }
  }
  return { groupId, adminId, reviewerId, members, tagged };
}

export type RunResult = { seasonId: string; runId: string; inputHash: string; configVersion: string };
export type RosterPlan = (member: Member) => "competing" | "awaiting_reply" | "declined" | "left";

const ROSTER_AT = new Date("2026-12-20T00:00:00Z");

/** Offers every member a place in the season, then has each reply as the plan says. Only competing members are scored. */
export async function fillRoster(population: SeededPopulation, seasonId: string, plan: RosterPlan = () => "competing") {
  const { addToRoster, replyToRoster } = await import("@/server/services/season-roster");
  const { groupId, adminId } = population;
  await addToRoster(adminId, { groupId, seasonId, participantIds: "everyone", correlationId: randomUUID() }, ROSTER_AT);
  for (const member of population.members) {
    const state = plan(member);
    const replies = state === "competing" ? ["accept"] as const : state === "declined" ? ["decline"] as const : state === "left" ? ["accept", "leave"] as const : [];
    for (const action of replies) await replyToRoster(member.userId, { seasonId, action, correlationId: randomUUID() }, ROSTER_AT);
  }
}

let seasonCounter = 0;

/** Create, freeze, activate, calculate and end one Simulation season over the seeded evidence. */
export async function runSimulationSeason(population: SeededPopulation, rules: Rules, version: string, options: { keepActive?: boolean; roster?: RosterPlan } = {}): Promise<RunResult> {
  const { activateSeason, createScoringConfig, createSeason, endSeason, freezeScoringConfig } = await import("@/server/services/season-lifecycle");
  const { requestSeasonCalculation } = await import("@/server/services/request-calculation");
  const { runCalculationOnce } = await import("@/server/jobs/calculation-worker");
  const { groupId, adminId } = population;
  seasonCounter += 1;

  const config = await createScoringConfig(adminId, { groupId, version, rules, rationale: `Simulation run testing: ${version}`, correlationId: randomUUID() });
  await freezeScoringConfig(adminId, { groupId, configId: config.id, effectiveFrom: new Date("2026-12-15T00:00:00Z"), reason: "Freeze for simulation run testing", correlationId: randomUUID() }, new Date("2026-12-15T00:00:00Z"));
  const season = await createSeason(adminId, {
    groupId, configId: config.id, name: `Simulation ${version} #${seasonCounter}`, startsOn: SEASON.startsOn, endsOn: SEASON.endsOn,
    baselineStartsOn: SEASON.baseline.startsOn, baselineEndsOn: SEASON.baseline.endsOn, correlationId: randomUUID(),
  });
  await fillRoster(population, season.id, options.roster);
  await activateSeason(adminId, { groupId, seasonId: season.id, reason: "Start simulation", correlationId: randomUUID() }, new Date("2027-01-01T00:00:00Z"));
  const run = await requestSeasonCalculation(adminId, { groupId, seasonId: season.id, cutoffAt: new Date(SEASON.cutoffAt), correlationId: randomUUID() }, new Date("2027-04-01T00:00:00Z"));
  const outcome = await drainWorker(runCalculationOnce, new Date("2027-04-01T00:00:01Z"));
  if (outcome !== "completed") throw new Error(`calculation did not complete: ${outcome}`);
  if (!options.keepActive) await endSeason(adminId, { groupId, seasonId: season.id, reason: "End simulation", correlationId: randomUUID() }, new Date("2027-04-01T00:10:00Z"));
  return { seasonId: season.id, runId: run.id, inputHash: run.inputHash, configVersion: version };
}

export async function drainWorker(runOnce: (options: { now?: Date }) => Promise<string>, now: Date): Promise<string> {
  let last = "idle";
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const outcome = await runOnce({ now });
    if (outcome === "idle") return last;
    last = outcome;
    if (outcome === "completed" || outcome === "failed") return outcome;
  }
  return last;
}

export type SnapshotRow = {
  participant_id: string; eligibility: "eligible" | "provisional"; reason_codes: string[];
  health_score: string | null; improvement_score: string | null; overall_score: string | null;
  health_rank: number | null; improvement_rank: number | null; overall_rank: number | null;
  trace: { markers: Record<string, { baselineSelectedIds: string[]; currentSelectedIds: string[]; maintenanceEligible: boolean; selectedImprovement: string; currentScore: string; baselineScore: string; weight: string }>; evidence: { baseline: Record<string, { selectedIds: string[] }>; current: Record<string, { selectedIds: string[] }> } };
};

export async function snapshots(pool: pg.Pool, runId: string): Promise<SnapshotRow[]> {
  const result = await pool.query<SnapshotRow>(`select participant_id, eligibility, reason_codes, health_score::text, improvement_score::text, overall_score::text, health_rank, improvement_rank, overall_rank, trace from score_snapshots where run_id = $1 order by participant_id`, [runId]);
  return result.rows;
}

export function toResultRow(row: SnapshotRow): ResultRow {
  return {
    participantId: row.participant_id, eligibility: row.eligibility, reasons: row.reason_codes,
    health: row.health_score, improvement: row.improvement_score, overall: row.overall_score,
    ranks: { health: row.health_rank, improvement: row.improvement_rank, overall: row.overall_rank },
    markers: row.trace.markers ?? {},
  };
}

export async function cleanupGroup(pool: pg.Pool, groupId: string) {
  const seasonIds = `(select id from seasons where group_id = $1)`;
  const runIds = `(select id from calculation_runs where season_id in ${seasonIds})`;
  const statements = [
    `delete from audit_events where metadata->>'groupId' = $1::text`,
    `delete from audit_events where entity_type = 'season' and entity_id in ${seasonIds}`,
    `delete from audit_events where entity_type = 'calculation_run' and entity_id in ${runIds}`,
    `delete from audit_events where entity_type = 'publication' and entity_id in (select id from publications where season_id in ${seasonIds})`,
    `delete from jobs where type = 'season_calculation' and payload->>'runId' in (select id::text from calculation_runs where season_id in ${seasonIds})`,
    `delete from badge_awards where run_id in ${runIds}`,
    `delete from score_snapshots where run_id in ${runIds}`,
    `update seasons set current_publication_id = null where group_id = $1`,
    `delete from roster_places where season_id in ${seasonIds}`,
    `delete from outbox where recipient_email like '%-' || $1::text || '@example.invalid'`,
    `delete from publications where season_id in ${seasonIds}`,
    `delete from calculation_runs where season_id in ${seasonIds}`,
    `delete from seasons where group_id = $1`,
    `delete from scoring_configs where group_id = $1`,
    `delete from dispute_events where dispute_id in (select id from disputes where participant_id in (select id from participants where group_id = $1))`,
    `delete from disputes where participant_id in (select id from participants where group_id = $1)`,
    `delete from evidence_reviews where measurement_id in (select id from measurements where group_id = $1)`,
    `update measurements set supersedes_id = null where group_id = $1`,
    `delete from measurements where group_id = $1`,
    `delete from consent_events where participant_id in (select id from participants where group_id = $1)`,
    `delete from scoring_profiles where participant_id in (select id from participants where group_id = $1)`,
    `delete from participants where group_id = $1`,
    `delete from role_grants where group_id = $1`,
    `delete from memberships where group_id = $1`,
    `delete from groups where id = $1`,
    `delete from "user" where email like '%-' || $1::text || '@example.invalid'`,
  ];
  for (const statement of statements) await pool.query(statement, [groupId]);
}
