import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run("friends", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const otherGroupId = randomUUID();
  // Ana, Ben, Cy and Di are active participants; Ed was removed from the competition; Flo is in another competition.
  const users = { ana: randomUUID(), ben: randomUUID(), cy: randomUUID(), di: randomUUID(), ed: randomUUID(), flo: randomUUID() };
  const people = { ana: randomUUID(), ben: randomUUID(), cy: randomUUID(), di: randomUUID(), ed: randomUUID(), flo: randomUUID() };
  const allUsers = Object.values(users);
  const at = new Date("2027-02-01T09:00:00.000Z");

  beforeAll(async () => {
    for (const id of allUsers) {
      await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic Friend', $2, true)`, [id, `friends-${randomUUID()}@example.invalid`]);
    }
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Friends Test', 'draft-test'), ($2, 'Other Friends Test', 'draft-test')`, [groupId, otherGroupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2), ($1, $3), ($1, $4), ($1, $5), ($1, $6), ($7, $8)`,
      [groupId, users.ana, users.ben, users.cy, users.di, users.ed, otherGroupId, users.flo]);
    await pool.query(`update memberships set status = 'removed', removed_at = now() where group_id = $1 and user_id = $2`, [groupId, users.ed]);
    for (const name of ["ana", "ben", "cy", "di", "ed"] as const) {
      await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone, participation_status) values ($1, $2, $3, $4, 'Etc/UTC', $5)`,
        [people[name], groupId, users[name], name.toUpperCase(), name === "ed" ? "removed" : "active"]);
    }
    await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'FLO', 'Etc/UTC')`, [people.flo, otherGroupId, users.flo]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where entity_type in ('friend_request', 'friendship') and metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from friend_requests where group_id in ($1, $2)`, [groupId, otherGroupId]);
    await pool.query(`delete from friendships where group_id in ($1, $2)`, [groupId, otherGroupId]);
    await pool.query(`delete from participants where group_id in ($1, $2)`, [groupId, otherGroupId]);
    await pool.query(`delete from memberships where group_id in ($1, $2)`, [groupId, otherGroupId]);
    await pool.query(`delete from groups where id in ($1, $2)`, [groupId, otherGroupId]);
    await pool.query(`delete from "user" where id = any($1::uuid[])`, [allUsers]);
    await pool.end();
  });

  const act = async (who: keyof typeof users, action: "send" | "cancel" | "accept" | "decline" | "unfriend", other: keyof typeof people) => {
    const { friendAction } = await import("@/server/services/friends");
    return friendAction(users[who], { participantId: people[other], action, correlationId: randomUUID() }, at);
  };
  const refusal = async (promise: Promise<unknown>) => promise.then(() => "no refusal", (error: { code?: string }) => error.code ?? String(error));
  const relationsOf = async (who: keyof typeof people) => {
    const { friendRelations } = await import("@/server/services/friends");
    const relations = await friendRelations(people[who]);
    return Object.fromEntries((Object.keys(people) as Array<keyof typeof people>).flatMap((name) => relations.has(people[name]) ? [[name, relations.get(people[name])]] : []));
  };
  const aliases = (rows: Array<{ alias: string }>) => rows.map((row) => row.alias);

  it("offers Add friend for every other active member of the competition, and nothing for anyone else", async () => {
    expect(await relationsOf("ana")).toEqual({ ben: "add", cy: "add", di: "add" });
  });

  it("opens a request the recipient sees and can respond to, and the sender sees as Requested", async () => {
    expect(await act("ana", "send", "ben")).toEqual({ participantId: people.ben, relation: "requested" });
    const { incomingFriendRequests, incomingFriendRequestCount, sentFriendRequests } = await import("@/server/services/friends");
    expect((await relationsOf("ana")).ben).toBe("requested");
    expect((await relationsOf("ben")).ana).toBe("respond");
    expect(aliases(await incomingFriendRequests(people.ben))).toEqual(["ANA"]);
    expect(await incomingFriendRequestCount(people.ben)).toBe(1);
    expect(aliases(await sentFriendRequests(people.ana))).toEqual(["BEN"]);
    expect(await refusal(act("ana", "send", "ben"))).toBe("request_already_open");
  });

  it("makes a crossed send a friendship, which both see", async () => {
    expect(await act("ben", "send", "ana")).toEqual({ participantId: people.ana, relation: "friends" });
    const { friendsOf, incomingFriendRequestCount } = await import("@/server/services/friends");
    expect(aliases(await friendsOf(people.ana))).toEqual(["BEN"]);
    expect(aliases(await friendsOf(people.ben))).toEqual(["ANA"]);
    expect(await incomingFriendRequestCount(people.ben)).toBe(0);
    expect(await refusal(act("ana", "send", "ben"))).toBe("already_friends");
  });

  it("lets the sender cancel, and the recipient's request disappears", async () => {
    await act("cy", "send", "di");
    expect(await act("cy", "cancel", "di")).toEqual({ participantId: people.di, relation: "add" });
    const { incomingFriendRequests } = await import("@/server/services/friends");
    expect(await incomingFriendRequests(people.di)).toEqual([]);
    expect(await refusal(act("cy", "cancel", "di"))).toBe("no_open_request");
  });

  it("lets the recipient decline without the sender being told: the sender simply sees Add friend again", async () => {
    await act("cy", "send", "di");
    expect(await refusal(act("cy", "accept", "di"))).toBe("no_open_request");
    expect(await act("di", "decline", "cy")).toEqual({ participantId: people.cy, relation: "add" });
    const { sentFriendRequests } = await import("@/server/services/friends");
    expect(await sentFriendRequests(people.cy)).toEqual([]);
    expect((await relationsOf("cy")).di).toBe("add");
  });

  it("lets the recipient accept a request", async () => {
    await act("di", "send", "ana");
    expect(await act("ana", "accept", "di")).toEqual({ participantId: people.di, relation: "friends" });
    const { friendsOf } = await import("@/server/services/friends");
    expect(aliases(await friendsOf(people.ana))).toEqual(["BEN", "DI"]);
  });

  it("shows an incoming request as a dashboard notice and on the app bar badge until it is answered", async () => {
    await act("cy", "send", "ana");
    const { openReplyNotices } = await import("@/server/services/notices");
    const { incomingFriendRequestCountForUser } = await import("@/server/services/friends");
    const notices = (await openReplyNotices(people.ana)).filter((notice) => notice.kind === "friend_request");
    expect(notices.map((notice) => notice.text)).toEqual(["CY sent you a friend request."]);
    expect(notices[0]?.accept).toEqual({ href: `/api/friends/${people.cy}`, body: { action: "accept" } });
    expect(await incomingFriendRequestCountForUser(users.ana)).toBe(1);
    expect(await incomingFriendRequestCountForUser(users.ed)).toBeNull();
    await act("ana", "decline", "cy");
    expect((await openReplyNotices(people.ana)).filter((notice) => notice.kind === "friend_request")).toEqual([]);
    expect(await incomingFriendRequestCountForUser(users.ana)).toBe(0);
  });

  it("lets either friend unfriend the other without them being told", async () => {
    expect(await act("ben", "unfriend", "ana")).toEqual({ participantId: people.ana, relation: "add" });
    const { friendsOf } = await import("@/server/services/friends");
    expect(aliases(await friendsOf(people.ana))).toEqual(["DI"]);
    expect((await relationsOf("ana")).ben).toBe("add");
    expect(await refusal(act("ben", "unfriend", "ana"))).toBe("not_friends");
  });

  it("refuses yourself, other competitions, removed participants and removed members", async () => {
    expect(await refusal(act("ana", "send", "ana"))).toBe("self");
    expect(await refusal(act("ana", "send", "flo"))).toBe("other_competition");
    expect(await refusal(act("ana", "send", "ed"))).toBe("participant_not_found");
    expect(await refusal(act("ed", "send", "ana"))).toBe("not_a_member");
  });

  it("lets the database hold at most one open request per pair, whichever way round", async () => {
    await pool.query(`insert into friend_requests (group_id, sender_id, recipient_id, state_changed_at) values ($1, $2, $3, now())`, [groupId, people.ben, people.cy]);
    await expect(pool.query(`insert into friend_requests (group_id, sender_id, recipient_id, state_changed_at) values ($1, $2, $3, now())`, [groupId, people.cy, people.ben])).rejects.toThrow(/friend_request_open_pair/);
  });

  it("records each change as an audit event", async () => {
    const { rows } = await pool.query<{ action: string }>(`select action from audit_events where entity_type in ('friend_request', 'friendship') and metadata->>'groupId' = $1`, [groupId]);
    expect(new Set(rows.map((row) => row.action))).toEqual(new Set([
      "friend_request.sent", "friend_request.accepted", "friend_request.cancelled", "friend_request.declined", "friendship.created", "friendship.ended",
    ]));
  });

  it("deletes all of a participant's friendships and requests, both ways", async () => {
    const { deleteFriendshipsAndRequestsOf, friendsOf, incomingFriendRequests } = await import("@/server/services/friends");
    const { db } = await import("@/server/db");
    // Ana's requests in any state: to Ben (accepted), from Di (accepted) and from Cy (declined).
    expect(await db.transaction((tx) => deleteFriendshipsAndRequestsOf(tx, people.ana))).toEqual({ friendships: 1, friendRequests: 3 });
    expect(await friendsOf(people.di)).toEqual([]);
    expect(aliases(await incomingFriendRequests(people.cy))).toEqual(["BEN"]);
  });
});
