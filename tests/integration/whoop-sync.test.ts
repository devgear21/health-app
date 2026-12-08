import { randomBytes, randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { decryptToken } from "@/server/integrations/token-crypto";

import recoveryPage from "../fixtures/whoop/recovery-page.json";
import sleepPage from "../fixtures/whoop/sleep-page.json";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

/** A stand-in for WHOOP: rotates refresh tokens like the real one and serves whatever sleep and recovery pages are set. */
function fakeWhoop(whoopUserId: number) {
  let rotations = 0;
  const state = {
    sleeps: structuredClone(sleepPage.records) as Array<Record<string, unknown>>,
    recoveries: structuredClone(recoveryPage.records) as Array<Record<string, unknown>>,
    refreshTokensSeen: [] as string[],
    apiCalls: 0,
    revoked: false,
    /** The `start` of each recovery read, so a test can tell a 3-day poll from a 30-day pull. */
    recoveryStarts: [] as string[],
    /** The bearer token of each revoke request, and whether WHOOP should refuse the next one. */
    revocations: [] as string[],
    revokeFails: false,
    /** Runs while a token refresh is in flight, so a test can disconnect mid-poll. */
    duringRefresh: null as null | (() => Promise<unknown>),
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/oauth/oauth2/token") {
      const form = new URLSearchParams(String(init?.body));
      let name = `from-${form.get("code")}`;
      if (form.get("grant_type") === "refresh_token") {
        state.refreshTokensSeen.push(form.get("refresh_token")!);
        await state.duringRefresh?.();
        if (state.revoked) return json({ error: "invalid_grant" }, 400);
        rotations += 1;
        name = `rotated-${rotations}`;
      }
      return json({ access_token: `access-${name}`, refresh_token: `refresh-${name}`, expires_in: 3600, scope: "read:recovery read:sleep read:profile read:body_measurement offline", token_type: "bearer" });
    }
    if (url.pathname === "/developer/v2/user/access" && init?.method === "DELETE") {
      state.revocations.push(new Headers(init.headers).get("authorization")!);
      return state.revokeFails ? json({}, 500) : new Response(null, { status: 204 });
    }
    state.apiCalls += 1;
    if (url.pathname === "/developer/v2/user/profile/basic") return json({ user_id: whoopUserId, email: "fake@example.invalid", first_name: "F", last_name: "W" });
    if (url.pathname === "/developer/v2/activity/sleep") return json({ records: state.sleeps, next_token: null });
    if (url.pathname === "/developer/v2/recovery") state.recoveryStarts.push(url.searchParams.get("start")!);
    if (url.pathname === "/developer/v2/recovery") return json({ records: state.recoveries, next_token: null });
    return json({}, 404);
  }) as typeof fetch;
  return { state, fetchImpl };
}

run.sequential("WHOOP connect and poll", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const users = [randomUUID(), randomUUID()];
  const participants = [randomUUID(), randomUUID()];
  const tokenKey = randomBytes(32).toString("base64");
  const config = { clientId: "client", clientSecret: "secret", redirectUri: "http://localhost:3000/api/integrations/whoop/callback" };
  const whoopUserId = 900_000_000 + Math.floor(Math.random() * 1_000_000);
  const whoop = fakeWhoop(whoopUserId);
  const deps = { config, tokenKey, fetch: whoop.fetchImpl, wait: async () => {} };
  const connectedAt = new Date("2026-12-03T12:00:00Z");
  const hours = (count: number) => new Date(connectedAt.getTime() + count * 3_600_000);

  const connection = async () => (await pool.query(
    `select id, external_user_id, access_token_ciphertext, refresh_token_ciphertext, last_poll_at, backfill_requested_at, last_synced_at from device_connections where participant_id = $1 and revoked_at is null`,
    [participants[0]],
  )).rows[0];
  const sleeps = async () => (await pool.query(
    `select source_event_id, normalized_payload, supersedes_id, provenance from measurements where participant_id = $1 and marker = 'sleep' order by created_at`,
    [participants[0]],
  )).rows;
  const dailyValues = async () => (await pool.query(
    `select local_date::text, value::text, source_record_id from wearable_daily_values where participant_id = $1 order by local_date`,
    [participants[0]],
  )).rows;

  beforeAll(async () => {
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'WHOOP Test', 'draft-test')`, [groupId]);
    for (const [index, userId] of users.entries()) {
      await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic WHOOP', $2, true)`, [userId, `whoop-${randomUUID()}@example.invalid`]);
      await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [groupId, userId]);
      await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, $4, 'Asia/Karachi')`, [participants[index], groupId, userId, `Synthetic WHOOP ${index}`]);
      await pool.query(`insert into consent_events (participant_id, actor_id, purpose, notice_version, decision) values ($1, $2, 'health_data_processing', 'draft-test', 'granted')`, [participants[index], userId]);
    }
  });

  afterAll(async () => {
    const ids = participants;
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1 or metadata->>'participantId' = any($2::text[])`, [groupId, ids]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from wearable_daily_values where participant_id = any($1::uuid[])`, [ids]);
    await pool.query(`delete from marker_sources where participant_id = any($1::uuid[])`, [ids]);
    await pool.query(`delete from device_connections where participant_id = any($1::uuid[])`, [ids]);
    await pool.query(`delete from consent_events where participant_id = any($1::uuid[])`, [ids]);
    await pool.query(`delete from participants where id = any($1::uuid[])`, [ids]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = any($1::uuid[])`, [users]);
    await pool.end();
  });

  it("connects a WHOOP account with sealed tokens and asks for a 30-day pull", async () => {
    const { connectWhoop } = await import("@/server/integrations/whoop/connection");
    expect(await connectWhoop(users[0]!, "code-1", { ...deps, now: () => connectedAt })).toBe("connected");
    const row = await connection();
    expect(row.external_user_id).toBe(String(whoopUserId));
    expect(row.access_token_ciphertext).not.toContain("access-from-code-1");
    expect(decryptToken(row.refresh_token_ciphertext, tokenKey)).toBe("refresh-from-code-1");
    expect(row.backfill_requested_at).toEqual(connectedAt);
  });

  it("refuses a WHOOP account that is already connected to someone else", async () => {
    const { connectWhoop } = await import("@/server/integrations/whoop/connection");
    expect(await connectWhoop(users[1]!, "code-2", deps)).toBe("account_in_use");
    expect((await pool.query(`select count(*)::int as n from device_connections where participant_id = $1`, [participants[1]])).rows[0].n).toBe(0);
  });

  it("pulls 30 days on the first poll: scored sleeps become verified measurements and resting heart rate becomes daily values", async () => {
    const { runWhoopPollOnce } = await import("@/server/jobs/whoop-poll");
    expect(await runWhoopPollOnce(deps, hours(0.1))).toMatchObject({ polled: 1, failed: 0 });

    expect(whoop.state.refreshTokensSeen).toEqual(["refresh-from-code-1"]);
    const row = await connection();
    expect(decryptToken(row.refresh_token_ciphertext, tokenKey)).toBe("refresh-rotated-1");
    expect(row.backfill_requested_at).toBeNull();
    expect(row.last_synced_at).not.toBeNull();

    expect(await sleeps()).toEqual([
      expect.objectContaining({ source_event_id: "whoop:sleep:ecfc6a15-4661-442f-a9a4-f160dd7afae8", normalized_payload: expect.objectContaining({ durationHours: "7.25" }), provenance: "verified_import", supersedes_id: null }),
      expect.objectContaining({ source_event_id: "whoop:sleep:5e6f7a8b-0000-4000-8000-00000000b1b1", supersedes_id: null }),
    ]);
    expect(await dailyValues()).toEqual([
      { local_date: "2026-12-01", value: "54", source_record_id: "whoop:recovery:ecfc6a15-4661-442f-a9a4-f160dd7afae8" },
      { local_date: "2026-12-02", value: "52", source_record_id: "whoop:recovery:5e6f7a8b-0000-4000-8000-00000000b1b1" },
    ]);
  });

  it("waits 6 hours between polls, then turns a rescored night into a Correction and updates its resting heart rate", async () => {
    const { runWhoopPollOnce } = await import("@/server/jobs/whoop-poll");
    expect(await runWhoopPollOnce(deps, hours(3))).toMatchObject({ polled: 0 });

    const night = whoop.state.sleeps[0] as { score: { stage_summary: { total_awake_time_milli: number } } };
    night.score.stage_summary.total_awake_time_milli = 900_000;
    (whoop.state.recoveries[0] as { score: { resting_heart_rate: number } }).score.resting_heart_rate = 55;
    expect(await runWhoopPollOnce(deps, hours(6.2))).toMatchObject({ polled: 1, failed: 0 });

    const stored = await sleeps();
    expect(stored).toHaveLength(3);
    expect(stored[2]).toMatchObject({ source_event_id: "whoop:sleep:ecfc6a15-4661-442f-a9a4-f160dd7afae8:rescore:1", supersedes_id: expect.any(String) });
    expect((await dailyValues())[0]).toMatchObject({ local_date: "2026-12-01", value: "55" });
    expect(decryptToken((await connection()).refresh_token_ciphertext, tokenKey)).toBe("refresh-rotated-2");
  });

  it("does not call WHOOP while health-data consent is withdrawn", async () => {
    const { runWhoopPollOnce } = await import("@/server/jobs/whoop-poll");
    await pool.query(`insert into consent_events (participant_id, actor_id, purpose, notice_version, decision) values ($1, $2, 'health_data_processing', 'draft-test', 'withdrawn')`, [participants[0], users[0]]);
    const callsBefore = whoop.state.apiCalls;
    const refreshesBefore = whoop.state.refreshTokensSeen.length;
    expect(await runWhoopPollOnce(deps, hours(13))).toMatchObject({ polled: 1, failed: 0 });
    expect(whoop.state.apiCalls).toBe(callsBefore);
    expect(whoop.state.refreshTokensSeen).toHaveLength(refreshesBefore);
  });

  it("pulls the last 30 days on the first poll after health-data consent is granted again", async () => {
    const { runWhoopPollOnce } = await import("@/server/jobs/whoop-poll");
    const { recordOwnConsent } = await import("@/server/services/profile-settings");
    await recordOwnConsent(users[0]!, { purpose: "health_data_processing", decision: "granted" });
    expect(await runWhoopPollOnce(deps, hours(13.1))).toMatchObject({ polled: 1, failed: 0 });
    expect(whoop.state.recoveryStarts.at(-1)).toBe(new Date(hours(13.1).getTime() - 30 * 86_400_000).toISOString());
    expect((await connection()).backfill_requested_at).toBeNull();

    // Granting again while already granted is not a resume: the routine 6-hourly poll carries on.
    await recordOwnConsent(users[0]!, { purpose: "health_data_processing", decision: "granted" });
    expect(await runWhoopPollOnce(deps, hours(13.2))).toMatchObject({ polled: 0 });
  });

  it("counts a revoked WHOOP grant as a failed poll and keeps the other connections going", async () => {
    const { runWhoopPollOnce } = await import("@/server/jobs/whoop-poll");
    whoop.state.revoked = true;
    expect(await runWhoopPollOnce(deps, hours(20))).toMatchObject({ polled: 1, failed: 1 });
    expect((await connection()).last_poll_at).toEqual(hours(20));
  });

  it("disconnecting revokes access at WHOOP and clears the stored tokens, keeping the measurements", async () => {
    const { disconnectOwnDevice } = await import("@/server/services/device-connections");
    whoop.state.revoked = false;
    const measurementsBefore = (await sleeps()).length;
    // The stored access token has expired, so a fresh one is fetched first and that is the one revoked.
    expect(await disconnectOwnDevice(users[0]!, "whoop", { whoop: deps })).toEqual({ revocation: "revoked" });
    expect(whoop.state.revocations.at(-1)).toMatch(/^Bearer access-rotated-\d+$/);
    const row = (await pool.query(`select revoked_at, access_token_ciphertext, refresh_token_ciphertext from device_connections where participant_id = $1 order by connected_at desc limit 1`, [participants[0]])).rows[0];
    expect(row).toMatchObject({ revoked_at: expect.any(Date), access_token_ciphertext: null, refresh_token_ciphertext: null });
    expect(await sleeps()).toHaveLength(measurementsBefore);
  });

  it("still disconnects when WHOOP cannot be reached to revoke", async () => {
    const { connectWhoop } = await import("@/server/integrations/whoop/connection");
    const { disconnectOwnDevice } = await import("@/server/services/device-connections");
    expect(await connectWhoop(users[0]!, "code-3", deps)).toBe("connected");
    whoop.state.revokeFails = true;
    expect(await disconnectOwnDevice(users[0]!, "whoop", { whoop: deps })).toEqual({ revocation: "not_revoked" });
    expect(await connection()).toBeUndefined();
  });

  it("a poll that was refreshing when the participant disconnected revokes the new grant instead of storing it", async () => {
    const { connectWhoop, syncWhoopConnection } = await import("@/server/integrations/whoop/connection");
    const { disconnectOwnDevice } = await import("@/server/services/device-connections");
    expect(await connectWhoop(users[0]!, "code-4", deps)).toBe("connected");
    const { id } = await connection();
    whoop.state.revokeFails = false;
    whoop.state.duringRefresh = async () => {
      whoop.state.duringRefresh = null;
      await disconnectOwnDevice(users[0]!, "whoop", { whoop: null });
    };
    expect(await syncWhoopConnection(id, 3, deps)).toEqual({ status: "disconnected" });
    expect(whoop.state.revocations.at(-1)).toMatch(/^Bearer access-rotated-\d+$/);
    const row = (await pool.query(`select access_token_ciphertext, refresh_token_ciphertext from device_connections where id = $1`, [id])).rows[0];
    expect(row).toEqual({ access_token_ciphertext: null, refresh_token_ciphertext: null });
  });
});
