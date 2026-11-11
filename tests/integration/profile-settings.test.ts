import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { latestConsentDecisions } from "@/domain/profiles/consent";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("private profile settings", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const participantUserId = randomUUID();
  const reviewerUserId = randomUUID();
  const participantId = randomUUID();

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values
       ($1, 'Synthetic Participant', $2, true), ($3, 'Synthetic Reviewer', $4, true)`,
      [
        participantUserId, `profile-${randomUUID()}@example.invalid`,
        reviewerUserId, `reviewer-${randomUUID()}@example.invalid`,
      ],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Profile Test', 'draft-test')`, [groupId]);
    await pool.query(
      `insert into memberships (group_id, user_id) values ($1, $2), ($1, $3)`,
      [groupId, participantUserId, reviewerUserId],
    );
    await pool.query(
      `insert into role_grants (group_id, user_id, role, granted_by) values
       ($1, $2, 'participant', $3), ($1, $3, 'reviewer', $3)`,
      [groupId, participantUserId, reviewerUserId],
    );
    await pool.query(
      `insert into participants (id, group_id, user_id, alias, time_zone)
       values ($1, $2, $3, 'Before Update', 'Etc/UTC')`,
      [participantId, groupId, participantUserId],
    );
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1 or entity_id = $2`, [groupId, participantId]);
    await pool.query(`delete from consent_events where participant_id = $1`, [participantId]);
    await pool.query(`delete from scoring_profiles where participant_id = $1`, [participantId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1, $2)`, [participantUserId, reviewerUserId]);
    await pool.end();
  });

  it("updates only the participant's self-service fields and audits the change", async () => {
    const { updateOwnProfile } = await import("@/server/services/profile-settings");
    const result = await updateOwnProfile(participantUserId, {
      alias: "Private Athlete",
      timeZone: "Asia/Karachi",
      privacyPreset: "marker_scores",
      correlationId: randomUUID(),
    });
    expect(result).toEqual({
      participantId, alias: "Private Athlete", timeZone: "Asia/Karachi", privacyPreset: "marker_scores",
    });
    const state = await pool.query(
      `select alias, time_zone, privacy_preset,
       (select count(*) from audit_events where entity_id = $1 and action = 'participant.settings_updated') as audits
       from participants where id = $1`,
      [participantId],
    );
    expect(state.rows[0]).toEqual({
      alias: "Private Athlete", time_zone: "Asia/Karachi", privacy_preset: "marker_scores", audits: "1",
    });
  });

  it("appends consent history and derives each purpose from its latest event", async () => {
    const { recordOwnConsent } = await import("@/server/services/profile-settings");
    await recordOwnConsent(participantUserId, { purpose: "participation", decision: "acknowledged" }, new Date("2026-10-23T10:00:00Z"));
    await recordOwnConsent(participantUserId, { purpose: "health_data_processing", decision: "granted" }, new Date("2026-10-23T10:01:00Z"));
    await recordOwnConsent(participantUserId, { purpose: "health_data_processing", decision: "withdrawn" }, new Date("2026-10-23T10:02:00Z"));
    const rows = await pool.query(
      `select purpose, decision, occurred_at, notice_version from consent_events where participant_id = $1 order by occurred_at`,
      [participantId],
    );
    expect(rows.rows).toHaveLength(3);
    expect(new Set(rows.rows.map((row) => row.notice_version))).toEqual(new Set(["draft-v0.1"]));
    expect(latestConsentDecisions(rows.rows.map((row) => ({
      purpose: row.purpose,
      decision: row.decision,
      occurredAt: row.occurred_at,
    })))).toEqual({ participation: "acknowledged", health_data_processing: "withdrawn" });
  });

  it("versions reviewer-managed scoring attributes with correction lineage", async () => {
    const { createScoringProfile } = await import("@/server/services/scoring-profiles");
    const first = await createScoringProfile(reviewerUserId, {
      groupId, participantId, ageBand: "30-39", referenceCategory: "Female",
      verifiedHeightCm: "168.400", reason: "Initial verified profile", correlationId: randomUUID(),
    }, new Date("2026-10-23T11:00:00Z"));
    const second = await createScoringProfile(reviewerUserId, {
      groupId, participantId, ageBand: "30-39", referenceCategory: "Female",
      verifiedHeightCm: "168.600", correctionOfId: first.id,
      reason: "Corrected verified height", correlationId: randomUUID(),
    }, new Date("2026-10-23T11:05:00Z"));

    expect([first.version, second.version]).toEqual([1, 2]);
    const rows = await pool.query(
      `select id, version, verified_height_cm, effective_from, effective_to, correction_of_id
       from scoring_profiles where participant_id = $1 order by version`,
      [participantId],
    );
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows[0]).toMatchObject({
      id: first.id, version: 1, verified_height_cm: "168.400", effective_to: new Date("2026-10-23T11:05:00Z"), correction_of_id: null,
    });
    expect(rows.rows[1]).toMatchObject({
      id: second.id, version: 2, verified_height_cm: "168.600", effective_to: null, correction_of_id: first.id,
    });
    const audits = await pool.query(
      `select count(*) from audit_events where action = 'scoring_profile.created' and metadata->>'participantId' = $1`,
      [participantId],
    );
    expect(audits.rows[0].count).toBe("2");
  });

  it("does not let an ordinary participant manage scoring attributes", async () => {
    const { createScoringProfile } = await import("@/server/services/scoring-profiles");
    await expect(createScoringProfile(participantUserId, {
      groupId, participantId, ageBand: "30-39", referenceCategory: "Female",
      verifiedHeightCm: "169", reason: "Unauthorized change", correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
  });
});
