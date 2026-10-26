import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("evidence review lifecycle", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const participantUserId = randomUUID();
  const reviewerUserId = randomUUID();
  const participantId = randomUUID();
  let measurementId: string;

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values
       ($1, 'Synthetic Evidence Owner', $2, true), ($3, 'Synthetic Reviewer', $4, true)`,
      [
        participantUserId, `evidence-owner-${randomUUID()}@example.invalid`,
        reviewerUserId, `evidence-reviewer-${randomUUID()}@example.invalid`,
      ],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Evidence Review Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2), ($1, $3)`, [groupId, participantUserId, reviewerUserId]);
    await pool.query(
      `insert into role_grants (group_id, user_id, role, granted_by) values
       ($1, $2, 'participant', $3), ($1, $3, 'reviewer', $3)`,
      [groupId, participantUserId, reviewerUserId],
    );
    await pool.query(
      `insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Evidence Owner', 'Etc/UTC')`,
      [participantId, groupId, participantUserId],
    );
    await pool.query(
      `insert into consent_events (participant_id, actor_id, purpose, notice_version, decision)
       values ($1, $2, 'health_data_processing', 'draft-v0.1', 'granted')`,
      [participantId, participantUserId],
    );
    const { submitOwnMeasurement } = await import("@/server/services/submit-measurement");
    const submitted = await submitOwnMeasurement(participantUserId, {
      measurement: { marker: "hba1c", value: "42", unit: "mmol/mol" },
      capturedAt: "2026-10-20T08:00:00Z",
      sourceTimeZone: "Etc/UTC",
      method: "laboratory report transcription",
      sourceEventId: randomUUID(),
      correlationId: randomUUID(),
    });
    measurementId = submitted.id;
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from evidence_reviews where measurement_id in (select id from measurements where group_id = $1)`, [groupId]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from consent_events where participant_id = $1`, [participantId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1, $2)`, [participantUserId, reviewerUserId]);
    await pool.end();
  });

  it("denies a participant even when they own the measurement", async () => {
    const { recordEvidenceReview } = await import("@/server/services/review-evidence");
    await expect(recordEvidenceReview(participantUserId, {
      groupId,
      measurementId,
      decision: "eligible",
      reason: "Self approval must not be allowed",
      flags: [],
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
  });

  it("appends reasoned reviewer decisions and matching audit revisions", async () => {
    const { recordEvidenceReview } = await import("@/server/services/review-evidence");
    const first = await recordEvidenceReview(reviewerUserId, {
      groupId,
      measurementId,
      decision: "not_comparable",
      reason: "Method documentation is incomplete",
      flags: ["method_missing", "method_missing"],
      correlationId: randomUUID(),
    });
    expect(first).toMatchObject({ decision: "not_comparable", flags: ["method_missing"] });
    const second = await recordEvidenceReview(reviewerUserId, {
      groupId,
      measurementId,
      decision: "eligible",
      reason: "Laboratory method documentation supplied",
      flags: [],
      correlationId: randomUUID(),
    });

    const history = await pool.query(
      `select id, reviewer_id, decision, flags, reason from evidence_reviews where measurement_id = $1 order by created_at, id`,
      [measurementId],
    );
    expect(history.rows).toEqual([
      { id: first.id, reviewer_id: reviewerUserId, decision: "not_comparable", flags: ["method_missing"], reason: "Method documentation is incomplete" },
      { id: second.id, reviewer_id: reviewerUserId, decision: "eligible", flags: [], reason: "Laboratory method documentation supplied" },
    ]);
    const audits = await pool.query(
      `select revision, metadata->>'decision' as decision from audit_events
       where entity_type = 'measurement' and entity_id = $1 order by revision`,
      [measurementId],
    );
    expect(audits.rows).toEqual([
      { revision: 1, decision: null },
      { revision: 2, decision: "not_comparable" },
      { revision: 3, decision: "eligible" },
    ]);
  });

  it("rejects new reviews of a superseded original", async () => {
    const { submitOwnMeasurement } = await import("@/server/services/submit-measurement");
    await submitOwnMeasurement(participantUserId, {
      measurement: { marker: "hba1c", value: "41", unit: "mmol/mol" },
      capturedAt: "2026-10-20T08:00:00Z",
      sourceTimeZone: "Etc/UTC",
      method: "laboratory report transcription",
      sourceEventId: randomUUID(),
      supersedesId: measurementId,
      correlationId: randomUUID(),
    });
    const { recordEvidenceReview } = await import("@/server/services/review-evidence");
    await expect(recordEvidenceReview(reviewerUserId, {
      groupId,
      measurementId,
      decision: "eligible",
      reason: "Should target the correction instead",
      flags: [],
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "measurement_superseded" }));
  });
});
