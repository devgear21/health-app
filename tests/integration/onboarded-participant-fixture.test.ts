import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { latestConsentDecisions, type ConsentDecision, type ConsentPurpose } from "@/domain/profiles/consent";
import { onboardingStep } from "@/domain/profiles/scoring-attributes";

import { seedOnboardedParticipant } from "../helpers/onboarded-participant";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

async function stepFor(pool: pg.Pool, participantId: string) {
  const events = await pool.query<{ purpose: ConsentPurpose; decision: ConsentDecision; occurredAt: Date }>(
    `select purpose, decision, occurred_at as "occurredAt" from consent_events where participant_id = $1`,
    [participantId],
  );
  const profiles = await pool.query(`select 1 from scoring_profiles where participant_id = $1 limit 1`, [participantId]);
  return onboardingStep({ decisions: latestConsentDecisions(events.rows), hasScoringProfile: profiles.rowCount! > 0 });
}

run.sequential("shared onboarded-participant fixture", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const userId = randomUUID();

  beforeAll(async () => {
    await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Fixture Participant', $2, true)`, [userId, `fixture-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Fixture Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [groupId, userId]);
  });

  // Cleans up by group as well, so a failure before the test's own cleanup does not also fail here.
  afterAll(async () => {
    await pool.query(`delete from consent_events where participant_id in (select id from participants where group_id = $1)`, [groupId]);
    await pool.query(`delete from scoring_profiles where participant_id in (select id from participants where group_id = $1)`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  it("seeds a participant the app treats as having finished onboarding, and cleans up after it", async () => {
    const seeded = await seedOnboardedParticipant(pool, { groupId, userId, alias: "Fixture Participant" });

    expect(await stepFor(pool, seeded.participantId)).toBe("complete");
    const participant = await pool.query(`select group_id, user_id, alias from participants where id = $1`, [seeded.participantId]);
    expect(participant.rows).toEqual([{ group_id: groupId, user_id: userId, alias: "Fixture Participant" }]);

    await seeded.cleanup();
    const left = await pool.query(
      `select (select count(*) from participants where id = $1)::int participants,
              (select count(*) from consent_events where participant_id = $1)::int consents,
              (select count(*) from scoring_profiles where participant_id = $1)::int profiles`,
      [seeded.participantId],
    );
    expect(left.rows[0]).toEqual({ participants: 0, consents: 0, profiles: 0 });
  });
});
