import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

// The owner's self-attested launch gates (docs/adr/0002). Set before any server module reads the environment.
Object.assign(process.env, {
  APP_DATA_MODE: "real", OFFICIAL_ACTIVATION_ENABLED: "true",
  LEGAL_READINESS_VERIFIED: "true", INCIDENT_RESPONSE_VERIFIED: "true", TRANSPORT_SECURITY_VERIFIED: "true", STORAGE_ENCRYPTION_VERIFIED: "true",
  BACKUP_RESTORE_VERIFIED: "true", RETENTION_POLICY_VERIFIED: "true", RETENTION_POLICY_VERSION: "owner-attested-v1", PROCESSOR_AGREEMENTS_VERIFIED: "true",
  OPERATIONAL_OWNERS_VERIFIED: "true", PRIVACY_NOTICE_APPROVED: "true", CLINICAL_REVIEW_VERIFIED: "true", LIVE_PARITY_VERIFIED: "true", POLICY_APPROVALS_VERIFIED: "true",
});

const rules = {
  activation: "official" as const,
  activationAllowed: true,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"] as Array<"vo2" | "waist_height" | "hba1c" | "resting_heart_rate" | "body_fat" | "sleep">,
  healthShare: "70", improvementShare: "30", progressMode: "protected" as const, progressGap: "20", maintenanceCredit: "25",
  referenceVersion: "brief-v1", lateEntryRule: "unranked" as const,
  evidencePolicy: { sleepMode: "combined" as const, waistMaximumDifferenceCm: "1", bodyFatMinimumCount: 3, hba1cTimingToleranceDays: 2 },
  healthyBands: { vo2: { minimum: "80" }, waist_height: { minimum: "80" }, hba1c: { minimum: "80" }, resting_heart_rate: { minimum: "80" }, body_fat: { minimum: "80" }, sleep: { minimum: "80" } },
};

run.sequential("official season with owner-attested launch gates", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const ownerId = randomUUID();
  const participantId = randomUUID();

  beforeAll(async () => {
    await pool.query(`insert into "user" (id,name,email,email_verified) values ($1,'Owner',$2,true)`, [ownerId, `official-owner-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into groups (id,name,policy_version) values ($1,'Official Test','v1')`, [groupId]);
    await pool.query(`insert into memberships (group_id,user_id) values ($1,$2)`, [groupId, ownerId]);
    await pool.query(`insert into role_grants (group_id,user_id,role,granted_by) values ($1,$2,'competition_admin',$2),($1,$2,'product_owner',$2)`, [groupId, ownerId]);
    await pool.query(`insert into participants (id,group_id,user_id,alias,time_zone) values ($1,$2,$3,'Owner','UTC')`, [participantId, groupId, ownerId]);
  });

  afterAll(async () => {
    const seasonIds = `select id from seasons where group_id = $1`;
    const runIds = `select id from calculation_runs where season_id in (${seasonIds})`;
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from audit_events where entity_type = 'season' and entity_id in (${seasonIds})`, [groupId]);
    await pool.query(`delete from audit_events where entity_type = 'calculation_run' and entity_id in (${runIds})`, [groupId]);
    await pool.query(`delete from audit_events where entity_type = 'publication' and entity_id in (select id from publications where season_id in (${seasonIds}))`, [groupId]);
    await pool.query(`delete from jobs where type = 'season_calculation' and payload->>'runId' in (select id::text from calculation_runs where season_id in (${seasonIds}))`, [groupId]);
    await pool.query(`delete from score_snapshots where run_id in (${runIds})`, [groupId]);
    await pool.query(`update seasons set current_publication_id = null where group_id = $1`, [groupId]);
    await pool.query(`delete from outbox where deduplication_key like 'publication%:participant:' || $1::text`, [participantId]);
    await pool.query(`delete from publications where season_id in (${seasonIds})`, [groupId]);
    await pool.query(`delete from calculation_runs where season_id in (${seasonIds})`, [groupId]);
    await pool.query(`delete from roster_places where season_id in (select id from seasons where group_id = $1)`, [groupId]);
    await pool.query(`delete from seasons where group_id = $1`, [groupId]);
    await pool.query(`delete from scoring_configs where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where id = $1`, [participantId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [ownerId]);
    await pool.end();
  });

  it("approves, freezes, activates, calculates and publishes an official season", async () => {
    const { activateSeason, approveScoringConfig, createScoringConfig, createSeason, freezeScoringConfig } = await import("@/server/services/season-lifecycle");
    const { requestSeasonCalculation } = await import("@/server/services/request-calculation");
    const { executeCalculationRun } = await import("@/server/jobs/calculation-worker");
    const { publishCalculation } = await import("@/server/services/publications");

    const config = await createScoringConfig(ownerId, { groupId, version: "season-1", rules, rationale: "Brief defaults, approved by the owner as one batch", correlationId: randomUUID() });
    await expect(freezeScoringConfig(ownerId, { groupId, configId: config.id, effectiveFrom: new Date("2027-01-01T00:00:00Z"), reason: "Not yet approved", correlationId: randomUUID() }))
      .rejects.toEqual(expect.objectContaining({ code: "approval_required" }));
    await approveScoringConfig(ownerId, { groupId, configId: config.id, reason: "Owner self-attestation (ADR 0002)", correlationId: randomUUID() });
    await freezeScoringConfig(ownerId, { groupId, configId: config.id, effectiveFrom: new Date("2027-01-01T00:00:00Z"), reason: "Season 1", correlationId: randomUUID() }, new Date("2026-12-31T00:00:00Z"));

    const season = await createSeason(ownerId, {
      groupId, configId: config.id, name: "Season 1", startsOn: "2027-01-01", endsOn: "2027-03-31",
      baselineStartsOn: "2027-01-01", baselineEndsOn: "2027-01-14", correlationId: randomUUID(),
    });
    expect(season.mode).toBe("official");
    // Only competing roster members are scored.
    await pool.query(`insert into roster_places (season_id,participant_id,state,added_by,added_at,state_changed_at) values ($1,$2,'competing',$3,now(),now())`, [season.id, participantId, ownerId]);
    await activateSeason(ownerId, { groupId, seasonId: season.id, reason: "Start", correlationId: randomUUID() }, new Date("2027-01-01T00:00:00Z"));

    const calculation = await requestSeasonCalculation(ownerId, { groupId, seasonId: season.id, cutoffAt: new Date("2027-04-01T00:00:00Z"), correlationId: randomUUID() }, new Date("2027-04-01T00:00:00Z"));
    // Run this season's calculation directly: draining the shared job queue could pick up another test file's job.
    await executeCalculationRun(calculation.id, new Date("2027-04-01T00:00:01Z"));
    const runState = await pool.query(`select state from calculation_runs where id = $1`, [calculation.id]);
    expect(runState.rows[0]).toEqual({ state: "completed" });

    const publication = await publishCalculation(ownerId, { groupId, seasonId: season.id, runId: calculation.id, reason: "First official board", correlationId: randomUUID() }, new Date("2027-04-01T00:01:00Z"));
    expect(publication).toMatchObject({ state: "published", sequence: 1 });
  });
});
