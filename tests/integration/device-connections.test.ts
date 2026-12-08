import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("device connections and Marker Source", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const userId = randomUUID();
  const participantId = randomUUID();
  const whoopId = randomUUID();
  const appleId = randomUUID();

  beforeAll(async () => {
    await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic Devices', $2, true)`, [userId, `devices-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Devices Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [groupId, userId]);
    await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Synthetic Devices', 'Etc/UTC')`, [participantId, groupId, userId]);
    await pool.query(
      `insert into device_connections (id, participant_id, provider, external_user_id, access_token_ciphertext, refresh_token_ciphertext, connected_at)
       values ($1, $3, 'whoop', 'whoop-devices', 'v1:a:b:c', 'v1:d:e:f', now()), ($2, $3, 'apple_hae', null, null, null, now())`,
      [whoopId, appleId, participantId],
    );
    await pool.query(`update device_connections set apple_ingest_token_hash = $2 where id = $1`, [appleId, `hash-${randomUUID()}`]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'participantId' = $1`, [participantId]);
    await pool.query(`delete from marker_sources where participant_id = $1`, [participantId]);
    await pool.query(`delete from device_connections where participant_id = $1`, [participantId]);
    await pool.query(`delete from participants where id = $1`, [participantId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  it("lists each enabled provider with the markers it supplies by default", async () => {
    const { ownDevices } = await import("@/server/services/device-connections");
    const devices = await ownDevices(userId, ["whoop", "apple_hae"]);
    expect(devices.map((device) => ({ provider: device.provider, connected: device.connection !== null, supplies: device.supplies }))).toEqual([
      { provider: "whoop", connected: true, supplies: ["resting_heart_rate", "sleep"] },
      { provider: "apple_hae", connected: true, supplies: ["vo2_max", "body_fat", "body_weight"] },
    ]);
    expect((await ownDevices(userId, ["apple_hae"])).map((device) => device.provider)).toEqual(["apple_hae"]);
  });

  it("moves a marker to another connection and says its baseline restarts", async () => {
    const { ownDevices, setOwnMarkerSource } = await import("@/server/services/device-connections");
    expect(await setOwnMarkerSource(userId, { marker: "sleep", provider: "apple_hae" })).toEqual({ baselineRestarts: true });
    expect(await setOwnMarkerSource(userId, { marker: "sleep", provider: "apple_hae" })).toEqual({ baselineRestarts: false });
    const devices = await ownDevices(userId, ["whoop", "apple_hae"]);
    expect(devices.find((device) => device.provider === "apple_hae")!.supplies).toEqual(["vo2_max", "sleep", "body_fat", "body_weight"]);
  });

  it("asks for a 30-day WHOOP pull when a marker moves to WHOOP, and not when it stays put", async () => {
    const { setOwnMarkerSource } = await import("@/server/services/device-connections");
    const backfill = async () => (await pool.query(`select backfill_requested_at from device_connections where id = $1`, [whoopId])).rows[0].backfill_requested_at;
    await pool.query(`update device_connections set backfill_requested_at = null where id = $1`, [whoopId]);
    expect(await setOwnMarkerSource(userId, { marker: "sleep", provider: "apple_hae" })).toEqual({ baselineRestarts: false });
    expect(await backfill()).toBeNull();
    expect(await setOwnMarkerSource(userId, { marker: "sleep", provider: "whoop" })).toEqual({ baselineRestarts: true });
    expect(await backfill()).toEqual(expect.any(Date));
    await pool.query(`update device_connections set backfill_requested_at = null where id = $1`, [whoopId]);
    expect(await setOwnMarkerSource(userId, { marker: "sleep", provider: "whoop" })).toEqual({ baselineRestarts: false });
    expect(await backfill()).toBeNull();
    await setOwnMarkerSource(userId, { marker: "sleep", provider: "apple_hae" });
  });

  it("refuses a provider that cannot supply the marker or is not connected", async () => {
    const { setOwnMarkerSource } = await import("@/server/services/device-connections");
    await expect(setOwnMarkerSource(userId, { marker: "vo2_max", provider: "whoop" })).rejects.toEqual(expect.objectContaining({ code: "cannot_supply" }));
  });

  it("disconnects a provider, clears its credentials and hands its markers back to the remaining connection", async () => {
    const { disconnectOwnDevice, ownDevices, setOwnMarkerSource } = await import("@/server/services/device-connections");
    await disconnectOwnDevice(userId, "apple_hae");
    const { rows } = await pool.query(`select revoked_at, apple_ingest_token_hash from device_connections where id = $1`, [appleId]);
    expect(rows[0]).toMatchObject({ revoked_at: expect.any(Date), apple_ingest_token_hash: null });
    const devices = await ownDevices(userId, ["whoop", "apple_hae"]);
    expect(devices.map((device) => ({ provider: device.provider, connected: device.connection !== null, supplies: device.supplies }))).toEqual([
      { provider: "whoop", connected: true, supplies: ["resting_heart_rate", "sleep"] },
      { provider: "apple_hae", connected: false, supplies: [] },
    ]);
    await expect(setOwnMarkerSource(userId, { marker: "sleep", provider: "apple_hae" })).rejects.toEqual(expect.objectContaining({ code: "not_connected" }));
    await expect(disconnectOwnDevice(userId, "apple_hae")).rejects.toEqual(expect.objectContaining({ code: "not_connected" }));

    await disconnectOwnDevice(userId, "whoop");
    const whoop = await pool.query(`select access_token_ciphertext, refresh_token_ciphertext, external_user_id from device_connections where id = $1`, [whoopId]);
    expect(whoop.rows[0]).toEqual({ access_token_ciphertext: null, refresh_token_ciphertext: null, external_user_id: "whoop-devices" });
  });
});
