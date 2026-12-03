import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("participant self-declared scoring profile", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const userId = randomUUID();
  const participantId = randomUUID();
  const configId = randomUUID();
  const seasonId = randomUUID();
  const input = { dateOfBirth: "1990-06-15", referenceCategory: "Female" as const, heightCm: "168.5", correlationId: randomUUID() };

  beforeAll(async () => {
    await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic Joiner', $2, true)`, [userId, `joiner-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Self Profile Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [groupId, userId]);
    await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Joiner', 'Etc/UTC')`, [participantId, groupId, userId]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from seasons where group_id = $1`, [groupId]);
    await pool.query(`delete from scoring_configs where group_id = $1`, [groupId]);
    await pool.query(`delete from consent_events where participant_id = $1`, [participantId]);
    await pool.query(`delete from scoring_profiles where participant_id = $1`, [participantId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  it("refuses a declaration until the privacy notice and health-data consent are recorded", async () => {
    const { declareOwnScoringProfile } = await import("@/server/services/scoring-profiles");
    await expect(declareOwnScoringProfile(userId, input)).rejects.toMatchObject({ code: "consent_required" });
  });

  it("records the participant's own profile with an age band derived from date of birth", async () => {
    const { recordOwnConsent } = await import("@/server/services/profile-settings");
    const { declareOwnScoringProfile } = await import("@/server/services/scoring-profiles");
    await recordOwnConsent(userId, { purpose: "participation", decision: "acknowledged" });
    await recordOwnConsent(userId, { purpose: "health_data_processing", decision: "granted" });
    const result = await declareOwnScoringProfile(userId, input, new Date("2026-11-13T10:00:00Z"));
    expect(result).toMatchObject({ version: 1, ageBand: "30-39" });
    const stored = await pool.query(`select age_band, date_of_birth::text dob, reference_category, verified_height_cm::text height, created_by from scoring_profiles where participant_id = $1`, [participantId]);
    expect(stored.rows).toEqual([{ age_band: "30-39", dob: "1990-06-15", reference_category: "Female", height: "168.500", created_by: userId }]);
    const audit = await pool.query(`select action from audit_events where entity_id = $1`, [result.id]);
    expect(audit.rows).toEqual([{ action: "scoring_profile.self_declared" }]);
  });

  it("refuses a date of birth outside the ages the competition scores, and stores nothing", async () => {
    const { declareOwnScoringProfile } = await import("@/server/services/scoring-profiles");
    await expect(declareOwnScoringProfile(userId, { ...input, dateOfBirth: "2026-10-30", correlationId: randomUUID() }, new Date("2026-11-13T11:00:00Z")))
      .rejects.toMatchObject({ code: "invalid_date_of_birth" });
    const stored = await pool.query(`select version from scoring_profiles where participant_id = $1`, [participantId]);
    expect(stored.rows).toEqual([{ version: 1 }]);
  });

  it("lets the participant change it before the season starts and keeps the earlier version", async () => {
    const { declareOwnScoringProfile } = await import("@/server/services/scoring-profiles");
    const result = await declareOwnScoringProfile(userId, { ...input, heightCm: "169", correlationId: randomUUID() }, new Date("2026-11-14T10:00:00Z"));
    expect(result.version).toBe(2);
    const stored = await pool.query(`select version, effective_to is not null closed from scoring_profiles where participant_id = $1 order by version`, [participantId]);
    expect(stored.rows).toEqual([{ version: 1, closed: true }, { version: 2, closed: false }]);
  });

  it("locks the profile once a season is active", async () => {
    await pool.query(`insert into scoring_configs (id, group_id, version, state, rules, rationale, content_hash, frozen_at, effective_from) values ($1, $2, 'self-profile-test', 'frozen', '{}', 'test', $3, now(), now())`, [configId, groupId, randomUUID()]);
    await pool.query(`insert into seasons (id, group_id, name, mode, starts_on, ends_on, baseline_starts_on, baseline_ends_on, state, config_id) values ($1, $2, 'Active', 'simulation', '2026-11-20', '2027-02-17', '2026-11-20', '2026-12-03', 'active', $3)`, [seasonId, groupId, configId]);
    const { declareOwnScoringProfile } = await import("@/server/services/scoring-profiles");
    await expect(declareOwnScoringProfile(userId, { ...input, heightCm: "190", correlationId: randomUUID() })).rejects.toMatchObject({ code: "locked_during_season" });
  });
});
