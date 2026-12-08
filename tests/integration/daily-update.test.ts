import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

const rules = {
  activation: "simulation_only" as const,
  activationAllowed: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"] as Array<"vo2" | "waist_height" | "hba1c" | "resting_heart_rate" | "body_fat" | "sleep">,
  healthShare: "70",
  improvementShare: "30",
  progressMode: "protected" as const,
  progressGap: "20",
  maintenanceCredit: "25",
  referenceVersion: "synthetic-ref-v1",
  lateEntryRule: "unranked" as const,
  evidencePolicy: { sleepMode: "duration-only" as const },
  healthyBands: {
    vo2: { minimum: "80" }, waist_height: { minimum: "80" }, hba1c: { minimum: "80" },
    resting_heart_rate: { minimum: "80" }, body_fat: { minimum: "80" }, sleep: { minimum: "80" },
  },
};

run.sequential("daily update and auto-publish", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const adminId = randomUUID();
  const participantId = randomUUID();
  const email = `daily-update-${randomUUID()}@example.invalid`;
  let seasonId: string;

  const seasonRuns = () => pool.query(`select idempotency_key, input_manifest from calculation_runs where season_id = $1 order by created_at`, [seasonId]);
  const seasonEmails = () => pool.query(`select type from outbox where recipient_email = $1`, [email]);
  async function drainCalculations(now: Date) {
    const { runCalculationOnce } = await import("@/server/jobs/calculation-worker");
    while ((await runCalculationOnce({ now })) !== "idle");
  }

  beforeAll(async () => {
    await pool.query(`insert into "user" (id,name,email,email_verified) values ($1,'Daily Admin',$2,true)`, [adminId, email]);
    await pool.query(`insert into groups (id,name,policy_version) values ($1,'Daily Update Test','draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id,user_id) values ($1,$2)`, [groupId, adminId]);
    await pool.query(`insert into role_grants (group_id,user_id,role,granted_by) values ($1,$2,'competition_admin',$2)`, [groupId, adminId]);
    await pool.query(`insert into participants (id,group_id,user_id,alias,time_zone) values ($1,$2,$3,'Daily Tester','UTC')`, [participantId, groupId, adminId]);
    const { activateSeason, createScoringConfig, createSeason, freezeScoringConfig } = await import("@/server/services/season-lifecycle");
    const config = await createScoringConfig(adminId, { groupId, version: "daily-v1", rules, rationale: "Daily update test", correlationId: randomUUID() });
    await freezeScoringConfig(adminId, { groupId, configId: config.id, effectiveFrom: new Date("2027-01-01T00:00:00Z"), reason: "Freeze", correlationId: randomUUID() }, new Date("2026-12-01T00:00:00Z"));
    const season = await createSeason(adminId, { groupId, configId: config.id, name: "Daily January", startsOn: "2027-01-01", endsOn: "2027-01-31", baselineStartsOn: "2027-01-01", baselineEndsOn: "2027-01-07", correlationId: randomUUID() });
    seasonId = season.id;
    // Only competing roster members are scored.
    await pool.query(`insert into roster_places (season_id,participant_id,state,added_by,added_at,state_changed_at) values ($1,$2,'competing',$3,now(),now())`, [seasonId, participantId, adminId]);
    await activateSeason(adminId, { groupId, seasonId, reason: "Start", correlationId: randomUUID() }, new Date("2027-01-01T00:00:00Z"));
  });

  afterAll(async () => {
    const inSeason = `(select id from calculation_runs where season_id = $1)`;
    await pool.query(`delete from audit_events where entity_type = 'season' and entity_id = $1`, [seasonId]);
    await pool.query(`delete from audit_events where entity_type = 'calculation_run' and entity_id in ${inSeason}`, [seasonId]);
    await pool.query(`delete from audit_events where entity_type = 'publication' and entity_id in (select id from publications where season_id = $1)`, [seasonId]);
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from jobs where type = 'season_calculation' and payload->>'runId' in (select id::text from calculation_runs where season_id = $1)`, [seasonId]);
    await pool.query(`delete from badge_awards where run_id in ${inSeason}`, [seasonId]);
    await pool.query(`delete from score_snapshots where run_id in ${inSeason}`, [seasonId]);
    await pool.query(`update seasons set current_publication_id = null where group_id = $1`, [groupId]);
    await pool.query(`delete from outbox where recipient_email = $1`, [email]);
    await pool.query(`delete from publications where season_id = $1`, [seasonId]);
    await pool.query(`delete from calculation_runs where season_id = $1`, [seasonId]);
    await pool.query(`delete from roster_places where season_id in (select id from seasons where group_id = $1)`, [groupId]);
    await pool.query(`delete from seasons where group_id = $1`, [groupId]);
    await pool.query(`delete from scoring_configs where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where id = $1`, [participantId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [adminId]);
    await pool.end();
  });

  it("queues nothing while the baseline window is open", async () => {
    const { runDailyUpdateOnce } = await import("@/server/jobs/daily-update");
    await runDailyUpdateOnce(new Date("2027-01-07T12:00:00Z"), { groupId });
    expect((await seasonRuns()).rows).toEqual([]);
  });

  it("queues one run the day after the baseline window closes, once, and publishes it without email", async () => {
    const { runDailyUpdateOnce } = await import("@/server/jobs/daily-update");
    await runDailyUpdateOnce(new Date("2027-01-08T03:00:00Z"), { groupId });
    await runDailyUpdateOnce(new Date("2027-01-08T03:01:00Z"), { groupId });
    const runs = (await seasonRuns()).rows;
    expect(runs.map((row) => row.idempotency_key)).toEqual([`scheduled-calculation:${seasonId}:daily:2027-01-08`]);
    expect(runs[0].input_manifest).toMatchObject({ asOf: "2027-01-08", schedule: { kind: "daily", dueOn: "2027-01-08" } });

    await drainCalculations(new Date("2027-01-08T03:02:00Z"));
    const published = await pool.query(`select p.state, p.published_by, p.published_by_service from publications p join seasons s on s.current_publication_id = p.id where s.id = $1`, [seasonId]);
    expect(published.rows).toEqual([{ state: "published", published_by: null, published_by_service: "daily-update" }]);
    expect((await seasonEmails()).rows).toEqual([]);
  });

  it("queues the final run the morning after the last day and emails the final standings", async () => {
    const { runDailyUpdateOnce } = await import("@/server/jobs/daily-update");
    await runDailyUpdateOnce(new Date("2027-02-01T03:00:00Z"), { groupId });
    const runs = (await seasonRuns()).rows;
    expect(runs.at(-1)).toMatchObject({ idempotency_key: `scheduled-calculation:${seasonId}:final:2027-01-31`, input_manifest: { asOf: "2027-01-31", schedule: { kind: "final" } } });

    await drainCalculations(new Date("2027-02-01T03:01:00Z"));
    const publications = await pool.query(`select sequence, state from publications where season_id = $1 order by sequence`, [seasonId]);
    expect(publications.rows).toEqual([{ sequence: 1, state: "superseded" }, { sequence: 2, state: "published" }]);
    expect((await seasonEmails()).rows).toEqual([{ type: "season_publication" }]);

    await runDailyUpdateOnce(new Date("2027-02-02T03:00:00Z"), { groupId });
    expect((await seasonRuns()).rows).toHaveLength(2);
  });
});
