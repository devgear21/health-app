import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("synced measurement intake", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const userId = randomUUID();
  const participantId = randomUUID();
  const whoopId = randomUUID();
  const appleId = randomUUID();

  const sleep = (sourceRecordId: string, duration: string, deviceModel = "WHOOP") => ({
    sourceRecordId,
    measurement: { marker: "sleep" as const, duration, unit: "hours" as const, sleepDate: "2026-12-01", onsetMinute: 1380, wakeMinute: 420 },
    capturedAt: "2026-12-01T07:00:00+05:00",
    method: "Wearable",
    deviceModel,
  });

  beforeAll(async () => {
    await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic Sync', $2, true)`, [userId, `sync-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Sync Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [groupId, userId]);
    await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Synthetic Sync', 'Asia/Karachi')`, [participantId, groupId, userId]);
    await pool.query(`insert into consent_events (participant_id, actor_id, purpose, notice_version, decision) values ($1, $2, 'health_data_processing', 'draft-test', 'granted')`, [participantId, userId]);
    await pool.query(
      `insert into device_connections (id, participant_id, provider, external_user_id, connected_at, body_fat_condition)
       values ($1, $3, 'whoop', 'whoop-user-1', now(), 'other_time'), ($2, $3, 'apple_hae', null, now(), 'morning_fasted')`,
      [whoopId, appleId, participantId],
    );
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from marker_sources where participant_id = $1`, [participantId]);
    await pool.query(`delete from device_connections where participant_id = $1`, [participantId]);
    await pool.query(`delete from consent_events where participant_id = $1`, [participantId]);
    await pool.query(`delete from participants where id = $1`, [participantId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  it("stores a WHOOP measurement as a verified service-created reading in the participant's time zone, and ignores a replay", async () => {
    const { ingestSyncedMeasurements } = await import("@/server/integrations/ingest");
    const first = await ingestSyncedMeasurements(whoopId, [sleep("whoop:sleep:a", "7.5")]);
    expect(first).toEqual({ status: "ok", results: [{ sourceRecordId: "whoop:sleep:a", outcome: "stored", measurementId: expect.any(String) }] });

    const { rows } = await pool.query(
      `select marker, source, source_event_id, normalized_payload, method, device_model, provenance, created_by, created_by_service, source_time_zone, supersedes_id
       from measurements where participant_id = $1`,
      [participantId],
    );
    expect(rows).toEqual([expect.objectContaining({
      marker: "sleep", source: "whoop", source_event_id: "whoop:sleep:a", normalized_payload: { durationHours: "7.5" },
      method: "Wearable", device_model: "WHOOP", provenance: "verified_import", created_by: null, created_by_service: "integration:whoop",
      source_time_zone: "Asia/Karachi", supersedes_id: null,
    })]);

    const replay = await ingestSyncedMeasurements(whoopId, [sleep("whoop:sleep:a", "7.5")]);
    expect(replay.status === "ok" && replay.results[0]!.outcome).toBe("replay");
  });

  it("drops a measurement from a connection that is not the marker's source, and stores Apple's own markers as self-reported", async () => {
    const { ingestSyncedMeasurements } = await import("@/server/integrations/ingest");
    const result = await ingestSyncedMeasurements(appleId, [
      sleep("apple:sleep:a", "7", "Apple Watch"),
      { sourceRecordId: "apple:vo2:a", measurement: { marker: "vo2_max", value: "44.2", unit: "ml/kg/min" }, capturedAt: "2026-12-01T09:00:00Z", method: "Wearable estimate", deviceModel: "Apple Watch", sourcePayload: { source: "Pod's Apple Watch" } },
    ]);
    expect(result.status === "ok" && result.results.map((item) => item.outcome)).toEqual(["not_marker_source", "stored"]);
    const { rows } = await pool.query(`select source, provenance, created_by_service, original_payload from measurements where participant_id = $1 and source = 'apple_hae'`, [participantId]);
    expect(rows).toEqual([expect.objectContaining({
      source: "apple_hae", provenance: "self_reported", created_by_service: "integration:apple_hae",
      original_payload: expect.objectContaining({ value: "44.2", sourcePayload: { source: "Pod's Apple Watch" } }),
    })]);
  });

  it("rejects a method or device the provider would not record", async () => {
    const { ingestSyncedMeasurements } = await import("@/server/integrations/ingest");
    const result = await ingestSyncedMeasurements(whoopId, [{ ...sleep("whoop:sleep:diary", "7"), method: "Sleep diary" }, sleep("whoop:sleep:other", "7", "Oura")]);
    expect(result.status === "ok" && result.results.map((item) => item.outcome)).toEqual(["method_rejected", "method_rejected"]);
  });

  it("records the body-fat condition set on the connection", async () => {
    const { ingestSyncedMeasurements } = await import("@/server/integrations/ingest");
    await ingestSyncedMeasurements(appleId, [{ sourceRecordId: "apple:bf:a", measurement: { marker: "body_fat", value: "18.4", unit: "%" }, capturedAt: "2026-12-01T07:30:00Z", method: "BIA / smart scale", deviceModel: "Withings Body+" }]);
    const { rows } = await pool.query(`select original_payload->>'conditionKey' as condition from measurements where participant_id = $1 and marker = 'body_fat'`, [participantId]);
    expect(rows).toEqual([{ condition: "morning_fasted" }]);
  });

  it("turns a rescore into a Correction of the latest measurement in the record's chain", async () => {
    const { ingestSyncedMeasurements } = await import("@/server/integrations/ingest");
    const original = await ingestSyncedMeasurements(whoopId, [sleep("whoop:sleep:b", "6")]);
    const rescored = await ingestSyncedMeasurements(whoopId, [sleep("whoop:sleep:b", "6.5")]);
    const rescoredAgain = await ingestSyncedMeasurements(whoopId, [sleep("whoop:sleep:b", "6")]);
    const replayOfLatest = await ingestSyncedMeasurements(whoopId, [sleep("whoop:sleep:b", "6")]);
    if (original.status !== "ok" || rescored.status !== "ok" || rescoredAgain.status !== "ok" || replayOfLatest.status !== "ok") throw new Error("expected ok");
    expect([rescored.results[0]!.outcome, rescoredAgain.results[0]!.outcome, replayOfLatest.results[0]!.outcome]).toEqual(["corrected", "corrected", "replay"]);

    const { rows } = await pool.query(
      `with recursive chain as (
         select id, supersedes_id, normalized_payload, 1 as depth from measurements where id = $1
         union all select m.id, m.supersedes_id, m.normalized_payload, chain.depth + 1 from measurements m join chain on m.supersedes_id = chain.id
       ) select id, supersedes_id, normalized_payload->>'durationHours' as hours from chain order by depth`,
      [original.results[0]!.measurementId],
    );
    expect(rows.map((row) => row.hours)).toEqual(["6", "6.5", "6"]);
    expect(rows[1].supersedes_id).toBe(rows[0].id);
    expect(rows[2].supersedes_id).toBe(rows[1].id);
    expect(rows[2].id).toBe(replayOfLatest.results[0]!.measurementId);
  });

  it("pauses without storing anything while health-data consent is withdrawn", async () => {
    const { ingestSyncedMeasurements } = await import("@/server/integrations/ingest");
    await pool.query(`insert into consent_events (participant_id, actor_id, purpose, notice_version, decision, occurred_at) values ($1, $2, 'health_data_processing', 'draft-test', 'withdrawn', now() + interval '1 second')`, [participantId, userId]);
    expect(await ingestSyncedMeasurements(whoopId, [sleep("whoop:sleep:paused", "7")])).toEqual({ status: "paused" });
    const { rows } = await pool.query(`select count(*)::int as count from measurements where source_event_id = 'whoop:sleep:paused'`);
    expect(rows[0].count).toBe(0);
  });

  it("refuses a disconnected connection", async () => {
    const { ingestSyncedMeasurements } = await import("@/server/integrations/ingest");
    await pool.query(`update device_connections set revoked_at = now() where id = $1`, [whoopId]);
    expect(await ingestSyncedMeasurements(whoopId, [sleep("whoop:sleep:gone", "7")])).toEqual({ status: "disconnected" });
  });
});
