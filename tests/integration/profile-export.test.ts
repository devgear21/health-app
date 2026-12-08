import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { seedOnboardedParticipant } from "../helpers/onboarded-participant";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run("participant data export: rosters and friends", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const [userId, friendUserId, askerUserId, askedUserId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const [participantId, friendId, askerId, askedId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const configId = randomUUID();
  const seasonId = randomUUID();
  const users = [userId, friendUserId, askerUserId, askedUserId];

  beforeAll(async () => {
    for (const [index, id] of users.entries()) {
      await pool.query(`insert into "user" (id,name,email,email_verified) values ($1,$2,$3,true)`, [id, `Synthetic Export ${index}`, `export-${randomUUID()}@example.invalid`]);
    }
    await pool.query(`insert into groups (id,name,policy_version) values ($1,'Export Test','draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id,user_id) select $1, unnest($2::uuid[])`, [groupId, users]);
    await seedOnboardedParticipant(pool, { groupId, userId, participantId, alias: "Synthetic Exporter" });
    await pool.query(
      `insert into participants (id,group_id,user_id,alias,time_zone) values ($1,$2,$3,'Synthetic Friend','Etc/UTC'),($4,$2,$5,'Synthetic Asker','Etc/UTC'),($6,$2,$7,'Synthetic Asked','Etc/UTC')`,
      [friendId, groupId, friendUserId, askerId, askerUserId, askedId, askedUserId],
    );
    const [low, high] = [participantId, friendId].sort();
    await pool.query(`insert into friendships (group_id,participant_low_id,participant_high_id) values ($1,$2,$3)`, [groupId, low, high]);
    await pool.query(
      `insert into friend_requests (group_id,sender_id,recipient_id,state,state_changed_at) values ($1,$2,$3,'open',now()),($1,$3,$4,'open',now()),($1,$5,$3,'accepted',now())`,
      [groupId, askerId, participantId, askedId, friendId],
    );
    await pool.query(`insert into scoring_configs (id,group_id,version,state,rules,rationale,content_hash,approvals) values ($1,$2,'export-v1','draft','{}','Synthetic',$3,'[]')`, [configId, groupId, "d".repeat(64)]);
    await pool.query(
      `insert into seasons (id,group_id,name,mode,starts_on,ends_on,baseline_starts_on,baseline_ends_on,state,config_id) values ($1,$2,'Spring export','simulation','2026-03-01','2026-06-01','2026-03-01','2026-03-07','draft',$3)`,
      [seasonId, groupId, configId],
    );
    await pool.query(`insert into roster_places (season_id,participant_id,state,added_by,added_at,state_changed_at) values ($1,$2,'competing',$3,now(),'2026-02-20T10:00:00Z')`, [seasonId, participantId, userId]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where entity_id=$1`, [participantId]);
    await pool.query(`delete from roster_places where season_id=$1`, [seasonId]);
    await pool.query(`delete from seasons where id=$1`, [seasonId]);
    await pool.query(`delete from scoring_configs where id=$1`, [configId]);
    await pool.query(`delete from friend_requests where group_id=$1`, [groupId]);
    await pool.query(`delete from friendships where group_id=$1`, [groupId]);
    await pool.query(`delete from wearable_daily_values where participant_id=$1`, [participantId]);
    await pool.query(`delete from marker_sources where participant_id=$1`, [participantId]);
    await pool.query(`delete from device_connections where participant_id=$1`, [participantId]);
    await pool.query(`delete from scoring_profiles where participant_id=$1`, [participantId]);
    await pool.query(`delete from consent_events where participant_id=$1`, [participantId]);
    await pool.query(`delete from participants where group_id=$1`, [groupId]);
    await pool.query(`delete from memberships where group_id=$1`, [groupId]);
    await pool.query(`delete from groups where id=$1`, [groupId]);
    await pool.query(`delete from "user" where id=any($1::uuid[])`, [users]);
    await pool.end();
  });

  it("includes the participant's roster places, friends' aliases and open friend requests", async () => {
    const { exportOwnProfile } = await import("@/server/services/export-profile");
    const exported = await exportOwnProfile(userId, randomUUID(), new Date("2026-10-23T12:00:00Z"));

    expect(exported.rosterPlaces).toEqual([{
      seasonName: "Spring export", mode: "simulation", startsOn: "2026-03-01", endsOn: "2026-06-01",
      state: "competing", stateChangedAt: new Date("2026-02-20T10:00:00Z"),
    }]);
    expect(exported.friends).toEqual([{ alias: "Synthetic Friend", since: expect.any(Date) }]);
    expect(exported.friendRequests).toEqual({
      incoming: [{ alias: "Synthetic Asker", sentAt: expect.any(Date) }],
      sent: [{ alias: "Synthetic Asked", sentAt: expect.any(Date) }],
    });
    const audit = await pool.query(`select metadata from audit_events where entity_id=$1 and action='participant.data_exported'`, [participantId]);
    expect(audit.rows[0].metadata).toMatchObject({ rosterPlaceCount: 1, friendCount: 1, openFriendRequestCount: 2 });
  });

  it("includes device connections without their secrets, Marker Sources and nightly wearable values", async () => {
    const { exportOwnProfile } = await import("@/server/services/export-profile");
    const connectionId = randomUUID();
    const externalUserId = `export-whoop-${randomUUID()}`;
    await pool.query(
      `insert into device_connections (id,participant_id,provider,external_user_id,access_token_ciphertext,refresh_token_ciphertext,apple_ingest_token_hash,scopes,connected_at) values ($1,$2,'whoop',$3,'v1:secret-access','v1:secret-refresh',$4,'read:sleep','2026-10-01T08:00:00Z')`,
      [connectionId, participantId, externalUserId, `secret-hash-${randomUUID()}`],
    );
    await pool.query(`insert into marker_sources (participant_id,marker,connection_id) values ($1,'sleep',$2)`, [participantId, connectionId]);
    await pool.query(`insert into wearable_daily_values (participant_id,connection_id,metric,local_date,value,source_record_id) values ($1,$2,'resting_heart_rate','2026-10-20','52','whoop:recovery:export')`, [participantId, connectionId]);

    const exported = await exportOwnProfile(userId, randomUUID(), new Date("2026-10-23T12:00:00Z"));
    expect(exported.deviceConnections).toEqual([{
      id: connectionId, provider: "whoop", externalUserId, scopes: "read:sleep", bodyFatCondition: "other_time",
      connectedAt: new Date("2026-10-01T08:00:00Z"), revokedAt: null, lastSyncedAt: null,
    }]);
    expect(exported.markerSources).toEqual([{ marker: "sleep", connectionId, updatedAt: expect.any(Date) }]);
    expect(exported.wearableDailyValues).toEqual([{
      connectionId, metric: "resting_heart_rate", localDate: "2026-10-20", value: "52", sourceRecordId: "whoop:recovery:export", sourcePayload: {}, createdAt: expect.any(Date), updatedAt: expect.any(Date),
    }]);
    expect(JSON.stringify(exported)).not.toMatch(/secret-/);
    const audit = await pool.query(`select metadata from audit_events where entity_id=$1 and action='participant.data_exported' order by revision desc limit 1`, [participantId]);
    expect(audit.rows[0].metadata).toMatchObject({ deviceConnectionCount: 1, wearableDailyValueCount: 1 });
  });
});
