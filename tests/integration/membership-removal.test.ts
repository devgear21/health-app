import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run("membership removal", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const adminId = randomUUID();
  const targetId = randomUUID();
  const participantId = randomUUID();
  const sessionId = randomUUID();

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values
       ($1, 'Synthetic Admin', $2, true), ($3, 'Synthetic Removed', $4, true)`,
      [adminId, `admin-${randomUUID()}@example.invalid`, targetId, `removed-${randomUUID()}@example.invalid`],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Removal Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2), ($1, $3)`, [groupId, adminId, targetId]);
    await pool.query(
      `insert into role_grants (group_id, user_id, role, granted_by) values
       ($1, $2, 'competition_admin', $2), ($1, $3, 'participant', $2)`,
      [groupId, adminId, targetId],
    );
    await pool.query(
      `insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Synthetic Removed', 'Etc/UTC')`,
      [participantId, groupId, targetId],
    );
    await pool.query(
      `insert into session (id, expires_at, token, updated_at, user_id) values ($1, now() + interval '1 day', $2, now(), $3)`,
      [sessionId, `synthetic-session-${randomUUID()}`, targetId],
    );
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where entity_type = 'membership' and metadata->>'userId' = $1`, [targetId]);
    await pool.query(`delete from session where user_id in ($1, $2)`, [adminId, targetId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1, $2)`, [adminId, targetId]);
    await pool.end();
  });

  it("refuses to let an admin remove themselves and changes nothing", async () => {
    const { removeMember } = await import("@/server/services/remove-member");
    await expect(removeMember(adminId, {
      groupId,
      userId: adminId,
      reason: "synthetic self-removal test",
      correlationId: randomUUID(),
    })).rejects.toMatchObject({ name: "MembershipRemovalError", code: "self_removal" });

    const result = await pool.query(
      `select
       (select status from memberships where group_id = $1 and user_id = $2) as membership_status,
       (select count(*) from role_grants where group_id = $1 and user_id = $2 and revoked_at is null) as active_roles`,
      [groupId, adminId],
    );
    expect(result.rows[0]).toEqual({ membership_status: "active", active_roles: "1" });
  });

  it("removes access, revokes roles and sessions, and preserves audited records", async () => {
    const { removeMember } = await import("@/server/services/remove-member");
    await removeMember(adminId, {
      groupId,
      userId: targetId,
      reason: "synthetic removal test",
      correlationId: randomUUID(),
    }, new Date("2026-10-23T12:00:00.000Z"));

    const result = await pool.query(
      `select
       (select status from memberships where group_id = $1 and user_id = $2) as membership_status,
       (select removed_at is not null from memberships where group_id = $1 and user_id = $2) as removed,
       (select count(*) from role_grants where group_id = $1 and user_id = $2 and revoked_at is null) as active_roles,
       (select count(*) from session where user_id = $2) as sessions,
       (select participation_status from participants where group_id = $1 and user_id = $2) as participation_status,
       (select count(*) from audit_events where entity_type = 'membership' and metadata->>'userId' = $2::text and action = 'membership.removed') as audits`,
      [groupId, targetId],
    );
    expect(result.rows[0]).toEqual({
      membership_status: "removed", removed: true, active_roles: "0", sessions: "0",
      participation_status: "removed", audits: "1",
    });
  });
});
