import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("manual measurement submission", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const userId = randomUUID();
  const participantId = randomUUID();
  let originalId: string;

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic Measurement', $2, true)`,
      [userId, `measurement-${randomUUID()}@example.invalid`],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Measurement Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [groupId, userId]);
    await pool.query(
      `insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Synthetic Measurement', 'Asia/Karachi')`,
      [participantId, groupId, userId],
    );
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from evidence_reviews where measurement_id in (select id from measurements where group_id = $1)`, [groupId]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from consent_events where participant_id = $1`, [participantId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  it("requires an active health-data consent decision", async () => {
    const { submitOwnMeasurement } = await import("@/server/services/submit-measurement");
    await expect(submitOwnMeasurement(userId, {
      measurement: { marker: "vo2_max", value: "40", unit: "ml/kg/min" },
      capturedAt: "2026-10-22T08:00:00+05:00",
      sourceTimeZone: "Asia/Karachi",
      method: "wearable estimate",
      sourceEventId: randomUUID(),
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "consent_required" }));
  });

  it("stores original and canonical values with actor, provenance, flags and audit attribution", async () => {
    const { recordOwnConsent } = await import("@/server/services/profile-settings");
    await recordOwnConsent(userId, { purpose: "health_data_processing", decision: "granted" });
    const { submitOwnMeasurement } = await import("@/server/services/submit-measurement");
    const sourceEventId = randomUUID();
    const input = {
      measurement: { marker: "waist_circumference" as const, value: "35.5", unit: "in" as const },
      capturedAt: "2026-10-22T08:00:00+05:00",
      sourceTimeZone: "Asia/Karachi",
      method: "tape at midpoint",
      deviceModel: "Synthetic Tape",
      sourceEventId,
      correlationId: randomUUID(),
    };
    const created = await submitOwnMeasurement(userId, input);
    originalId = created.id;
    expect(created).toMatchObject({ replay: false, status: "counted", flags: [] });

    const state = await pool.query(
      `select marker, source, source_event_id, original_payload, original_unit, normalized_payload,
       normalization_version, intake_flags, captured_at, source_time_zone, method, device_model,
       provenance, created_by, created_by_service,
       (select count(*) from audit_events where entity_id = $1 and action = 'measurement.submitted') as audits
       from measurements where id = $1`,
      [created.id],
    );
    expect(state.rows[0]).toMatchObject({
      marker: "waist_circumference",
      source: "manual",
      source_event_id: sourceEventId,
      original_payload: input.measurement,
      original_unit: "in",
      normalized_payload: { value: "90.17" },
      normalization_version: "manual-v1",
      intake_flags: [],
      source_time_zone: "Asia/Karachi",
      method: "tape at midpoint",
      device_model: "Synthetic Tape",
      provenance: "self_reported",
      created_by: userId,
      created_by_service: null,
      audits: "1",
    });

    const replay = await submitOwnMeasurement(userId, { ...input, correlationId: randomUUID() });
    expect(replay).toEqual({ id: created.id, replay: true, status: "counted" });
    await expect(submitOwnMeasurement(userId, {
      ...input,
      capturedAt: "2026-10-22T09:00:00+05:00",
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "idempotency_conflict" }));
  });

  it("appends one correction without modifying or multiply superseding the original", async () => {
    const { submitOwnMeasurement } = await import("@/server/services/submit-measurement");
    const corrected = await submitOwnMeasurement(userId, {
      measurement: { marker: "waist_circumference", value: "90", unit: "cm" },
      capturedAt: "2026-10-22T08:00:00+05:00",
      sourceTimeZone: "Asia/Karachi",
      method: "tape at midpoint",
      sourceEventId: randomUUID(),
      supersedesId: originalId,
      correlationId: randomUUID(),
    });
    const lineage = await pool.query(
      `select id, original_payload, supersedes_id from measurements where id in ($1, $2) order by supersedes_id nulls first`,
      [originalId, corrected.id],
    );
    expect(lineage.rows).toEqual([
      { id: originalId, original_payload: { marker: "waist_circumference", value: "35.5", unit: "in" }, supersedes_id: null },
      { id: corrected.id, original_payload: { marker: "waist_circumference", value: "90", unit: "cm" }, supersedes_id: originalId },
    ]);

    await expect(submitOwnMeasurement(userId, {
      measurement: { marker: "waist_circumference", value: "91", unit: "cm" },
      capturedAt: "2026-10-22T08:00:00+05:00",
      sourceTimeZone: "Asia/Karachi",
      method: "tape at midpoint",
      sourceEventId: randomUUID(),
      supersedesId: originalId,
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "invalid_correction" }));
  });

  it("exports machine-readable measurement, consent and correction history without internal storage fields", async () => {
    const { exportOwnProfile } = await import("@/server/services/export-profile");
    const exported = await exportOwnProfile(userId, randomUUID(), new Date("2026-10-23T12:00:00Z"));
    expect(exported.schemaVersion).toBe("health-leaderboard-participant-export-v1");
    expect(exported.exportedAt).toBe("2026-10-23T12:00:00.000Z");
    expect(exported.participant.id).toBe(participantId);
    expect(exported.consentEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({ purpose: "health_data_processing", decision: "granted" }),
    ]));
    expect(exported.measurements).toHaveLength(2);
    expect(exported.measurements[1]).toEqual(expect.objectContaining({ supersedesId: originalId }));
    expect(exported.measurements[0]).not.toHaveProperty("payloadHash");
    expect(exported.evidenceFiles).toEqual([]);
    const audit = await pool.query(
      `select count(*) from audit_events where entity_id = $1 and action = 'participant.data_exported'`,
      [participantId],
    );
    expect(audit.rows[0].count).toBe("1");
  });

  it("flags a large jump from the previous reading, ignoring readings that were corrected", async () => {
    const { submitOwnMeasurement } = await import("@/server/services/submit-measurement");
    const vo2 = (value: string, capturedAt: string, supersedesId?: string) => submitOwnMeasurement(userId, {
      measurement: { marker: "vo2_max" as const, value, unit: "ml/kg/min" as const }, capturedAt, sourceTimeZone: "Etc/UTC",
      method: "Laboratory test", sourceEventId: randomUUID(), supersedesId, correlationId: randomUUID(),
    });
    expect(await vo2("38", "2026-10-01T08:00:00Z")).toMatchObject({ status: "counted", flags: [] });
    const typo = await vo2("83", "2026-10-02T08:00:00Z");
    expect(typo).toMatchObject({ status: "needs_review", flags: ["large_change_from_previous"] });
    expect(await vo2("39", "2026-10-02T08:00:00Z", typo.id)).toMatchObject({ status: "counted", flags: [] });
    expect(await vo2("40", "2026-10-03T08:00:00Z")).toMatchObject({ status: "counted", flags: [] });
  });
});
