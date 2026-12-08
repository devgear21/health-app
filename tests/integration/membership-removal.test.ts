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
  const friendUserId = randomUUID();
  const friendId = randomUUID();
  const strangerUserId = randomUUID();
  const strangerId = randomUUID();
  const configId = randomUUID();
  const seasonId = randomUUID();
  const [whoopConnectionId, appleConnectionId] = [randomUUID(), randomUUID()];

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values
       ($1, 'Synthetic Admin', $2, true), ($3, 'Synthetic Removed', $4, true), ($5, 'Synthetic Friend', $6, true), ($7, 'Synthetic Stranger', $8, true)`,
      [adminId, `admin-${randomUUID()}@example.invalid`, targetId, `removed-${randomUUID()}@example.invalid`,
        friendUserId, `friend-${randomUUID()}@example.invalid`, strangerUserId, `stranger-${randomUUID()}@example.invalid`],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Removal Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2), ($1, $3), ($1, $4), ($1, $5)`, [groupId, adminId, targetId, friendUserId, strangerUserId]);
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
      `insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Synthetic Friend', 'Etc/UTC'), ($4, $2, $5, 'Synthetic Stranger', 'Etc/UTC')`,
      [friendId, groupId, friendUserId, strangerId, strangerUserId],
    );
    const [low, high] = [participantId, friendId].sort();
    await pool.query(`insert into friendships (group_id, participant_low_id, participant_high_id) values ($1, $2, $3)`, [groupId, low, high]);
    await pool.query(
      `insert into friend_requests (group_id, sender_id, recipient_id, state, state_changed_at) values
       ($1, $2, $3, 'accepted', now()), ($1, $4, $2, 'open', now())`,
      [groupId, participantId, friendId, strangerId],
    );
    await pool.query(`insert into scoring_configs (id, group_id, version, state, rules, rationale, content_hash, approvals) values ($1, $2, 'removal-v1', 'draft', '{}', 'Synthetic', $3, '[]')`, [configId, groupId, "d".repeat(64)]);
    await pool.query(
      `insert into seasons (id, group_id, name, mode, starts_on, ends_on, baseline_starts_on, baseline_ends_on, state, config_id) values
       ($1, $2, 'Removal season', 'simulation', '2026-01-01', '2026-04-01', '2026-01-01', '2026-01-07', 'draft', $3)`,
      [seasonId, groupId, configId],
    );
    await pool.query(`insert into roster_places (season_id, participant_id, state, added_by, added_at, state_changed_at) values ($1, $2, 'competing', $3, now(), now())`, [seasonId, participantId, adminId]);
    await pool.query(
      `insert into session (id, expires_at, token, updated_at, user_id) values ($1, now() + interval '1 day', $2, now(), $3)`,
      [sessionId, `synthetic-session-${randomUUID()}`, targetId],
    );
    await pool.query(
      `insert into device_connections (id, participant_id, provider, external_user_id, access_token_ciphertext, refresh_token_ciphertext, apple_ingest_token_hash, connected_at) values
       ($1, $3, 'whoop', $4, 'v1:a:b:c', 'v1:d:e:f', null, now()), ($2, $3, 'apple_hae', null, null, null, $5, now())`,
      [whoopConnectionId, appleConnectionId, participantId, `removal-whoop-${randomUUID()}`, `removal-hash-${randomUUID()}`],
    );
    await pool.query(`insert into marker_sources (participant_id, marker, connection_id) values ($1, 'sleep', $2)`, [participantId, whoopConnectionId]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where entity_type = 'membership' and metadata->>'userId' = $1`, [targetId]);
    await pool.query(`delete from session where user_id in ($1, $2)`, [adminId, targetId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from roster_places where season_id = $1`, [seasonId]);
    await pool.query(`delete from seasons where id = $1`, [seasonId]);
    await pool.query(`delete from scoring_configs where id = $1`, [configId]);
    await pool.query(`delete from friend_requests where group_id = $1`, [groupId]);
    await pool.query(`delete from friendships where group_id = $1`, [groupId]);
    await pool.query(`delete from audit_events where entity_type = 'device_connection' and metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from marker_sources where participant_id = $1`, [participantId]);
    await pool.query(`delete from device_connections where participant_id = $1`, [participantId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1, $2, $3, $4)`, [adminId, targetId, friendUserId, strangerUserId]);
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
    const removal = await removeMember(adminId, {
      groupId,
      userId: targetId,
      reason: "synthetic removal test",
      correlationId: randomUUID(),
    }, new Date("2026-10-23T12:00:00.000Z"), { whoop: null });

    // Wearable grants are closed with the membership: tokens and the Apple hash go, measurements would stay.
    expect([...removal.providerRevocations].sort()).toEqual(["local_only", "not_revoked"]);
    const wearables = await pool.query(
      `select
       (select count(*) from device_connections where participant_id = $1 and revoked_at is null) as live,
       (select count(*) from device_connections where participant_id = $1 and (access_token_ciphertext is not null or refresh_token_ciphertext is not null or apple_ingest_token_hash is not null)) as with_credentials,
       (select count(*) from marker_sources where participant_id = $1) as sources,
       (select count(*) from audit_events where entity_type = 'device_connection' and action = 'device_connection.provider_revoked' and metadata->>'groupId' = $2) as revocation_audits`,
      [participantId, groupId],
    );
    expect(wearables.rows[0]).toEqual({ live: "0", with_credentials: "0", sources: "0", revocation_audits: "2" });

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

  it("deletes the removed participant's friendships and friend requests but keeps their roster places", async () => {
    const result = await pool.query(
      `select
       (select count(*) from friendships where participant_low_id = $1 or participant_high_id = $1) as friendships,
       (select count(*) from friend_requests where sender_id = $1 or recipient_id = $1) as friend_requests,
       (select count(*) from roster_places where participant_id = $1) as roster_places,
       (select count(*) from participants where id in ($2, $3)) as others`,
      [participantId, friendId, strangerId],
    );
    expect(result.rows[0]).toEqual({ friendships: "0", friend_requests: "0", roster_places: "1", others: "2" });
  });

  it("shows the removed participant on the season's roster only under the anonymised alias", async () => {
    const { seasonRoster } = await import("@/server/services/season-roster");
    const { rosterRows } = await import("@/domain/rosters/participants-view");
    const [row] = rosterRows({ roster: await seasonRoster(seasonId), viewerId: friendId, seasonEnded: false, friendAction: () => "add" });
    expect(row).toMatchObject({ participantId, alias: `Deleted participant ${participantId.slice(0, 8)}`, hasPhoto: false, friendAction: null });
  });
});
