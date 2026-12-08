import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run("season roster", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const otherGroupId = randomUUID();
  const configId = randomUUID();
  const seasonId = randomUUID();
  const endedSeasonId = randomUUID();
  const adminUser = randomUUID();
  // Ana, Ben, Cy and Di are active participants; Ed was removed from the competition; Flo is in another competition.
  const users = { ana: randomUUID(), ben: randomUUID(), cy: randomUUID(), di: randomUUID(), ed: randomUUID(), flo: randomUUID() };
  const people = { ana: randomUUID(), ben: randomUUID(), cy: randomUUID(), di: randomUUID(), ed: randomUUID(), flo: randomUUID() };
  const allUsers = [adminUser, ...Object.values(users)];
  const at = new Date("2027-02-01T09:00:00.000Z");

  beforeAll(async () => {
    for (const id of allUsers) {
      await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic Roster', $2, true)`, [id, `roster-${randomUUID()}@example.invalid`]);
    }
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Roster Test', 'draft-test'), ($2, 'Other Roster Test', 'draft-test')`, [groupId, otherGroupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2), ($1, $3), ($1, $4), ($1, $5), ($1, $6), ($1, $7), ($8, $9)`,
      [groupId, adminUser, users.ana, users.ben, users.cy, users.di, users.ed, otherGroupId, users.flo]);
    await pool.query(`update memberships set status = 'removed', removed_at = now() where group_id = $1 and user_id = $2`, [groupId, users.ed]);
    await pool.query(`insert into role_grants (group_id, user_id, role, granted_by) values ($1, $2, 'competition_admin', $2)`, [groupId, adminUser]);
    for (const name of ["ana", "ben", "cy", "di", "ed"] as const) {
      await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone, participation_status) values ($1, $2, $3, $4, 'Etc/UTC', $5)`,
        [people[name], groupId, users[name], name.toUpperCase(), name === "ed" ? "removed" : "active"]);
    }
    await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'FLO', 'Etc/UTC')`, [people.flo, otherGroupId, users.flo]);
    await pool.query(`insert into scoring_configs (id, group_id, version, state, rules, rationale, content_hash, approvals) values ($1, $2, 'roster-v1', 'draft', '{}', 'Synthetic', $3, '[]')`, [configId, groupId, "e".repeat(64)]);
    await pool.query(`insert into seasons (id, group_id, name, mode, starts_on, ends_on, baseline_starts_on, baseline_ends_on, state, config_id) values
      ($1, $3, 'Roster spring', 'simulation', '2027-01-01', '2027-04-01', '2027-01-01', '2027-01-14', 'active', $4),
      ($2, $3, 'Roster winter', 'simulation', '2026-09-01', '2026-12-01', '2026-09-01', '2026-09-14', 'ended', $4)`,
    [seasonId, endedSeasonId, groupId, configId]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where entity_type = 'roster_place' and metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from roster_places where season_id in ($1, $2)`, [seasonId, endedSeasonId]);
    await pool.query(`delete from seasons where group_id = $1`, [groupId]);
    await pool.query(`delete from scoring_configs where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id in ($1, $2)`, [groupId, otherGroupId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id in ($1, $2)`, [groupId, otherGroupId]);
    await pool.query(`delete from groups where id in ($1, $2)`, [groupId, otherGroupId]);
    await pool.query(`delete from "user" where id = any($1::uuid[])`, [allUsers]);
    await pool.end();
  });

  const competing = async () => {
    const { db } = await import("@/server/db");
    const { competesIn } = await import("@/server/db/competing");
    const { participants } = await import("@/server/db/schema");
    return (await db.select({ id: participants.id }).from(participants).where(competesIn(seasonId, participants.id))).map((row) => row.id);
  };

  const roster = async () => {
    const { seasonRoster } = await import("@/server/services/season-roster");
    return (await seasonRoster(seasonId)).map((place) => [place.alias, place.state]);
  };

  it("lets an admin add selected members, who then await a reply", async () => {
    const { addToRoster } = await import("@/server/services/season-roster");
    const result = await addToRoster(adminUser, { groupId, seasonId, participantIds: [people.ana, people.ben], correlationId: randomUUID() }, at);
    expect(result.added.sort()).toEqual([people.ana, people.ben].sort());
    expect(await roster()).toEqual([["ANA", "awaiting_reply"], ["BEN", "awaiting_reply"]]);
  });

  it("refuses to add someone already on the roster, or anyone who is not an active member, and changes nothing", async () => {
    const { addToRoster } = await import("@/server/services/season-roster");
    for (const [participantIds, code] of [
      [[people.cy, people.ana], "already_on_roster"],
      [[people.ed], "not_a_member"],
      [[people.flo], "not_a_member"],
    ] as const) {
      await expect(addToRoster(adminUser, { groupId, seasonId, participantIds: [...participantIds], correlationId: randomUUID() }, at))
        .rejects.toMatchObject({ name: "RosterError", code });
    }
    expect(await roster()).toEqual([["ANA", "awaiting_reply"], ["BEN", "awaiting_reply"]]);
  });

  it("refuses roster changes by someone who is not a competition admin", async () => {
    const { addToRoster, removeFromRoster } = await import("@/server/services/season-roster");
    await expect(addToRoster(users.cy, { groupId, seasonId, participantIds: [people.cy], correlationId: randomUUID() }, at)).rejects.toMatchObject({ name: "AccessError" });
    await expect(removeFromRoster(users.cy, { groupId, seasonId, participantId: people.ana, correlationId: randomUUID() }, at)).rejects.toMatchObject({ name: "AccessError" });
  });

  it("adds every active member not yet on the roster with Add everyone", async () => {
    const { addToRoster } = await import("@/server/services/season-roster");
    const result = await addToRoster(adminUser, { groupId, seasonId, participantIds: "everyone", correlationId: randomUUID() }, at);
    expect(result.added.sort()).toEqual([people.cy, people.di].sort());
    expect(await roster()).toEqual([["ANA", "awaiting_reply"], ["BEN", "awaiting_reply"], ["CY", "awaiting_reply"], ["DI", "awaiting_reply"]]);
  });

  it("lets participants accept or decline, and a declined participant accept later", async () => {
    const { replyToRoster } = await import("@/server/services/season-roster");
    expect(await replyToRoster(users.ana, { seasonId, action: "accept", correlationId: randomUUID() }, at)).toMatchObject({ participantId: people.ana, state: "competing" });
    await replyToRoster(users.ben, { seasonId, action: "decline", correlationId: randomUUID() }, at);
    await replyToRoster(users.cy, { seasonId, action: "decline", correlationId: randomUUID() }, at);
    await replyToRoster(users.cy, { seasonId, action: "accept", correlationId: randomUUID() }, at);
    expect(await roster()).toEqual([["ANA", "competing"], ["BEN", "declined"], ["CY", "competing"], ["DI", "awaiting_reply"]]);
  });

  it("lets a competing participant leave, and only an admin can bring them back", async () => {
    const { addToRoster, replyToRoster } = await import("@/server/services/season-roster");
    await replyToRoster(users.cy, { seasonId, action: "leave", correlationId: randomUUID() }, at);
    await expect(replyToRoster(users.cy, { seasonId, action: "accept", correlationId: randomUUID() }, at)).rejects.toMatchObject({ code: "not_allowed_from_state" });
    expect(await roster()).toContainEqual(["CY", "left"]);
    await addToRoster(adminUser, { groupId, seasonId, participantIds: [people.cy], correlationId: randomUUID() }, at);
    expect(await roster()).toContainEqual(["CY", "awaiting_reply"]);
  });

  it("refuses a reply from someone outside the season's competition", async () => {
    const { replyToRoster } = await import("@/server/services/season-roster");
    await expect(replyToRoster(users.flo, { seasonId, action: "accept", correlationId: randomUUID() }, at)).rejects.toMatchObject({ code: "season_not_found" });
    await expect(replyToRoster(users.ed, { seasonId, action: "accept", correlationId: randomUUID() }, at)).rejects.toMatchObject({ code: "not_a_member" });
  });

  it("names only competing, still-active members as competing", async () => {
    expect(await competing()).toEqual([people.ana]);
  });

  it("lists a participant's roster places with the replies open to them", async () => {
    const { participantRosterPlaces } = await import("@/server/services/season-roster");
    expect(await participantRosterPlaces(people.ben)).toEqual([expect.objectContaining({
      seasonId, seasonName: "Roster spring", seasonState: "active", mode: "simulation", startsOn: "2027-01-01", endsOn: "2027-04-01",
      state: "declined", seasonEnded: false, replies: ["accept"],
    })]);
    expect(await participantRosterPlaces(people.ed)).toEqual([]);
  });

  it("lists the active members an admin can still add", async () => {
    const { membersNotOnRoster, removeFromRoster } = await import("@/server/services/season-roster");
    expect(await membersNotOnRoster(groupId, seasonId)).toEqual([]);
    await removeFromRoster(adminUser, { groupId, seasonId, participantId: people.di, correlationId: randomUUID() }, at);
    expect(await membersNotOnRoster(groupId, seasonId)).toEqual([{ participantId: people.di, alias: "DI" }]);
  });

  it("lets an admin remove a competing participant, who is then not on the roster at all", async () => {
    const { participantRosterPlaces, removeFromRoster } = await import("@/server/services/season-roster");
    expect(await removeFromRoster(adminUser, { groupId, seasonId, participantId: people.ana, correlationId: randomUUID() }, at)).toMatchObject({ previousState: "competing" });
    expect(await roster()).toEqual([["BEN", "declined"], ["CY", "awaiting_reply"]]);
    expect(await competing()).toEqual([]);
    expect(await participantRosterPlaces(people.ana)).toEqual([]);
    await expect(removeFromRoster(adminUser, { groupId, seasonId, participantId: people.ana, correlationId: randomUUID() }, at)).rejects.toMatchObject({ code: "not_on_roster" });
  });

  it("refuses every roster change once the season has ended", async () => {
    const { addToRoster, replyToRoster } = await import("@/server/services/season-roster");
    await expect(addToRoster(adminUser, { groupId, seasonId: endedSeasonId, participantIds: "everyone", correlationId: randomUUID() }, at)).rejects.toMatchObject({ code: "season_ended" });
    await expect(replyToRoster(users.ben, { seasonId: endedSeasonId, action: "accept", correlationId: randomUUID() }, at)).rejects.toMatchObject({ code: "season_ended" });
  });

  it("audits every roster change with who made it", async () => {
    const result = await pool.query(
      `select action, count(*)::int as n from audit_events where entity_type = 'roster_place' and metadata->>'groupId' = $1 group by action order by action`, [groupId]);
    expect(result.rows).toEqual([
      { action: "roster_place.accepted", n: 2 },
      { action: "roster_place.added", n: 5 },
      { action: "roster_place.declined", n: 2 },
      { action: "roster_place.left", n: 1 },
      { action: "roster_place.removed", n: 2 },
    ]);
  });
});
