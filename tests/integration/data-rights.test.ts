import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("data deletion requests", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const participantUserId = randomUUID();
  const administratorId = randomUUID();
  const reviewerId = randomUUID();
  const participantId = randomUUID();
  const friendUserId = randomUUID();
  const friendId = randomUUID();
  let requestId = "";

  // Erasure runs only under a verified, versioned retention policy. The env is read when the services are first
  // imported, so this file sets its own policy before any test imports them, whatever the shell has.
  const RETENTION_POLICY_VERSION = "synthetic-test-v1";
  const shellPolicy = { verified: process.env.RETENTION_POLICY_VERIFIED, version: process.env.RETENTION_POLICY_VERSION };
  process.env.RETENTION_POLICY_VERIFIED = "true";
  process.env.RETENTION_POLICY_VERSION = RETENTION_POLICY_VERSION;

  beforeAll(async () => {
    await pool.query(`insert into "user" (id, name, email, email_verified) values ($1,'Synthetic Participant',$2,true),($3,'Synthetic Administrator',$4,true),($5,'Synthetic Reviewer',$6,true)`, [participantUserId, `rights-${randomUUID()}@example.invalid`, administratorId, `rights-admin-${randomUUID()}@example.invalid`, reviewerId, `rights-reviewer-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into groups (id,name,policy_version) values ($1,'Data Rights Test','draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id,user_id) values ($1,$2),($1,$3),($1,$4)`, [groupId, participantUserId, administratorId, reviewerId]);
    await pool.query(`insert into role_grants (group_id,user_id,role,granted_by) values ($1,$2,'participant',$3),($1,$3,'competition_admin',$3),($1,$4,'reviewer',$3)`, [groupId, participantUserId, administratorId, reviewerId]);
    await pool.query(`insert into participants (id,group_id,user_id,alias,time_zone) values ($1,$2,$3,'Synthetic Rights Participant','Etc/UTC')`, [participantId, groupId, participantUserId]);
    await pool.query(`insert into "user" (id,name,email,email_verified) values ($1,'Synthetic Friend',$2,true)`, [friendUserId, `rights-friend-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into memberships (group_id,user_id) values ($1,$2)`, [groupId, friendUserId]);
    await pool.query(`insert into participants (id,group_id,user_id,alias,time_zone) values ($1,$2,$3,'Synthetic Rights Friend','Etc/UTC')`, [friendId, groupId, friendUserId]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId'=$1`, [groupId]);
    await pool.query(`delete from deletion_requests where group_id=$1`, [groupId]);
    await pool.query(`delete from dispute_events where dispute_id in (select id from disputes where group_id=$1)`, [groupId]);
    await pool.query(`delete from disputes where group_id=$1`, [groupId]);
    await pool.query(`delete from evidence_files where group_id=$1`, [groupId]);
    await pool.query(`delete from evidence_reviews where measurement_id in (select id from measurements where group_id=$1)`, [groupId]);
    await pool.query(`delete from measurements where group_id=$1`, [groupId]);
    await pool.query(`delete from scoring_profiles where participant_id=$1`, [participantId]);
    await pool.query(`delete from consent_events where participant_id=$1`, [participantId]);
    await pool.query(`delete from session where user_id in ($1,$2,$3)`, [participantUserId, administratorId, reviewerId]);
    await pool.query(`delete from account where user_id in ($1,$2,$3)`, [participantUserId, administratorId, reviewerId]);
    await pool.query(`delete from authorization_failures where group_id=$1`, [groupId]);
    await pool.query(`delete from role_grants where group_id=$1`, [groupId]);
    await pool.query(`delete from friend_requests where group_id=$1`, [groupId]);
    await pool.query(`delete from friendships where group_id=$1`, [groupId]);
    await pool.query(`delete from wearable_daily_values where participant_id=$1`, [participantId]);
    await pool.query(`delete from marker_sources where participant_id=$1`, [participantId]);
    await pool.query(`delete from device_connections where participant_id=$1`, [participantId]);
    await pool.query(`delete from participants where group_id=$1`, [groupId]);
    await pool.query(`delete from memberships where group_id=$1`, [groupId]);
    await pool.query(`delete from groups where id=$1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1,$2,$3,$4)`, [participantUserId, administratorId, reviewerId, friendUserId]);
    await pool.end();
    for (const [key, value] of [["RETENTION_POLICY_VERIFIED", shellPolicy.verified], ["RETENTION_POLICY_VERSION", shellPolicy.version]] as const) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });

  it("records one pending self-service request and audits it", async () => {
    const { createOwnDeletionRequest } = await import("@/server/services/data-rights");
    const created = await createOwnDeletionRequest(participantUserId, { reason: "Remove eligible personal data", correlationId: randomUUID() });
    requestId = created.id;
    expect(created.state).toBe("pending");
    await expect(createOwnDeletionRequest(participantUserId, { reason: "Duplicate", correlationId: randomUUID() })).rejects.toMatchObject({ code: "pending_request_exists" });
    const evidence = await pool.query(`select state, reason, (select count(*) from audit_events where entity_type='deletion_request' and entity_id=$1 and action='data_deletion.requested') as audits from deletion_requests where id=$1`, [requestId]);
    expect(evidence.rows[0]).toEqual({ state: "pending", reason: "Remove eligible personal data", audits: "1" });
  });

  it("records a bounded authorization denial without health data", async () => {
    const { requireSessionGroupAction } = await import("@/server/auth/require-session-action");
    await expect(requireSessionGroupAction(new Headers(), groupId, "manage_data_rights")).rejects.toMatchObject({ code: "unauthenticated" });
    const result = await pool.query(`select user_id,action,reason from authorization_failures where group_id=$1 order by occurred_at desc limit 1`, [groupId]);
    expect(result.rows[0]).toEqual({ user_id: null, action: "manage_data_rights", reason: "unauthenticated" });
  });

  it("denies a reviewer and records an administrator retention outcome", async () => {
    const { resolveDeletionRequest } = await import("@/server/services/data-rights");
    const input = { groupId, requestId, outcome: "retained_under_exception" as const, rationale: "Published season and dispute audit retention period remains open", correlationId: randomUUID() };
    await expect(resolveDeletionRequest(reviewerId, input)).rejects.toMatchObject({ code: "forbidden" });
    const resolved = await resolveDeletionRequest(administratorId, input, new Date("2026-10-23T14:00:00Z"));
    expect(resolved).toMatchObject({ id: requestId, state: "resolved", outcome: "retained_under_exception" });
    await expect(resolveDeletionRequest(administratorId, { ...input, correlationId: randomUUID() })).rejects.toMatchObject({ code: "already_resolved" });
    const evidence = await pool.query(`select state,outcome,resolution_rationale,resolved_by,(select count(*) from audit_events where entity_type='deletion_request' and entity_id=$1) as audits from deletion_requests where id=$1`, [requestId]);
    expect(evidence.rows[0]).toEqual({ state: "resolved", outcome: "retained_under_exception", resolution_rationale: input.rationale, resolved_by: administratorId, audits: "2" });
  });

  it("blocks open disputes, then executes an approved policy-versioned erasure idempotently", async () => {
    const { createOwnDeletionRequest, executeDeletionRequest, resolveDeletionRequest } = await import("@/server/services/data-rights");
    const { readPrivateFile, writePrivateFile } = await import("@/server/storage/private-files");
    const evidenceKey = `${randomUUID()}/${randomUUID()}`;
    const photoKey = `${randomUUID()}/${randomUUID()}`;
    await writePrivateFile(evidenceKey, Buffer.from("synthetic evidence"));
    await writePrivateFile(photoKey, Buffer.from("synthetic photo"));
    await pool.query(`update participants set photo_storage_key=$2,photo_media_type='image/png',photo_byte_size=15,photo_sha256=$3 where id=$1`, [participantId, photoKey, "a".repeat(64)]);
    await pool.query(`insert into consent_events (participant_id,actor_id,purpose,notice_version,decision) values ($1,$2,'health_data_processing','draft-v0.1','granted')`, [participantId, participantUserId]);
    await pool.query(`insert into scoring_profiles (participant_id,version,age_band,reference_category,verified_height_cm,effective_from,created_by) values ($1,1,'30-39','synthetic','170',now(),$2)`, [participantId, administratorId]);
    const measurementId = randomUUID();
    await pool.query(`insert into measurements (id,group_id,participant_id,marker,source,source_event_id,payload_hash,original_payload,original_unit,normalized_payload,normalization_version,captured_at,method,provenance,created_by,idempotency_key) values ($1,$2,$3,'hba1c','manual',$4,$5,'{"value":"5.5"}','percent','{"value":"5.5"}','v1',now(),'laboratory','self_reported',$6,$7)`, [measurementId, groupId, participantId, `rights-${randomUUID()}`, "b".repeat(64), participantUserId, randomUUID()]);
    await pool.query(`insert into evidence_files (group_id,participant_id,measurement_id,storage_key,original_file_name,media_type,byte_size,sha256,created_by) values ($1,$2,$3,$4,'synthetic.txt','text/plain',18,$5,$6)`, [groupId, participantId, measurementId, evidenceKey, "c".repeat(64), participantUserId]);
    const disputeId = randomUUID();
    await pool.query(`insert into disputes (id,group_id,participant_id,kind,subject,description,created_by) values ($1,$2,$3,'correction_request','Synthetic open dispute','Must block erasure',$4)`, [disputeId, groupId, participantId, participantUserId]);
    await pool.query(`insert into session (id,expires_at,token,updated_at,user_id) values ($1,now()+interval '1 day',$2,now(),$3)`, [randomUUID(), `rights-session-${randomUUID()}`, participantUserId]);
    await pool.query(`insert into account (id,account_id,provider_id,user_id,password,updated_at) values ($1,$2,'credential',$3,'synthetic-hash',now())`, [randomUUID(), participantUserId, participantUserId]);
    const request = await createOwnDeletionRequest(participantUserId, { reason: "Erase all eligible data", correlationId: randomUUID() });
    await resolveDeletionRequest(administratorId, { groupId, requestId: request.id, outcome: "approved_for_execution", rationale: "Synthetic policy approval test", correlationId: randomUUID() });
    const correlationId = randomUUID();
    const execution = { groupId, requestId: request.id, policyVersion: RETENTION_POLICY_VERSION, confirmation: "ERASE_APPROVED_PARTICIPANT_DATA" as const, correlationId };
    await expect(executeDeletionRequest(administratorId, execution)).rejects.toMatchObject({ code: "open_dispute_blocked" });
    await pool.query(`update disputes set state='resolved',resolved_at=now() where id=$1`, [disputeId]);
    const configId = randomUUID(); const seasonId = randomUUID(); const runId = randomUUID(); const snapshotId = randomUUID(); const publicationId = randomUUID();
    await pool.query(`insert into scoring_configs (id,group_id,version,state,rules,rationale,content_hash,approvals) values ($1,$2,'erasure-blocker-v1','draft','{}','Synthetic blocker',$3,'[]')`, [configId, groupId, "d".repeat(64)]);
    await pool.query(`insert into seasons (id,group_id,name,mode,starts_on,ends_on,baseline_starts_on,baseline_ends_on,state,config_id) values ($1,$2,$3,'simulation','2026-01-01','2026-04-01','2026-01-01','2026-01-07','ended',$4)`, [seasonId, groupId, `Erasure blocker ${randomUUID()}`, configId]);
    await pool.query(`insert into calculation_runs (id,season_id,input_manifest,input_hash,config_version,reference_version,engine_version,state,cutoff_at,idempotency_key,completed_at) values ($1,$2,'{}',$3,'v1','v1','v1','completed',now(),$4,now())`, [runId, seasonId, "e".repeat(64), randomUUID()]);
    await pool.query(`insert into score_snapshots (id,run_id,participant_id,trace,eligibility) values ($1,$2,$3,'{}','eligible')`, [snapshotId, runId, participantId]);
    await pool.query(`insert into publications (id,season_id,run_id,sequence,state,manifest,manifest_hash,reason,published_by,published_at) values ($1,$2,$3,1,'published','{}',$4,'Synthetic publication blocker',$5,now())`, [publicationId, seasonId, runId, "f".repeat(64), administratorId]);
    await expect(executeDeletionRequest(administratorId, execution)).rejects.toMatchObject({ code: "published_history_blocked" });
    await pool.query(`delete from publications where id=$1`, [publicationId]);
    const [low, high] = [participantId, friendId].sort();
    await pool.query(`insert into friendships (group_id,participant_low_id,participant_high_id) values ($1,$2,$3)`, [groupId, low, high]);
    await pool.query(`insert into friend_requests (group_id,sender_id,recipient_id,state,state_changed_at) values ($1,$2,$3,'accepted',now()),($1,$3,$2,'declined',now())`, [groupId, participantId, friendId]);
    await pool.query(`insert into roster_places (season_id,participant_id,state,added_by,added_at,state_changed_at) values ($1,$2,'competing',$3,now(),now())`, [seasonId, participantId, administratorId]);
    const [whoopConnectionId, appleConnectionId] = [randomUUID(), randomUUID()];
    await pool.query(`insert into device_connections (id,participant_id,provider,external_user_id,access_token_ciphertext,refresh_token_ciphertext,connected_at) values ($1,$3,'whoop',$4,'v1:a:b:c','v1:d:e:f',now()),($2,$3,'apple_hae',null,null,null,now())`, [whoopConnectionId, appleConnectionId, participantId, `rights-whoop-${randomUUID()}`]);
    await pool.query(`update device_connections set apple_ingest_token_hash=$2 where id=$1`, [appleConnectionId, `rights-hash-${randomUUID()}`]);
    await pool.query(`insert into marker_sources (participant_id,marker,connection_id) values ($1,'sleep',$2)`, [participantId, appleConnectionId]);
    await pool.query(`insert into wearable_daily_values (participant_id,connection_id,metric,local_date,value,source_record_id) values ($1,$2,'resting_heart_rate','2026-10-20','52','whoop:recovery:rights')`, [participantId, whoopConnectionId]);
    const result = await executeDeletionRequest(administratorId, execution, new Date("2026-10-23T15:00:00Z"));
    expect([...result.providerRevocations].sort()).toEqual(["local_only", "not_revoked"]);
    expect(result).toMatchObject({ replayed: false, summary: { deviceConnections: 2, wearableDailyValues: 1, measurements: 1, scoringProfiles: 1, snapshots: 1, disputes: 1, evidenceFiles: 1, friendships: 1, friendRequests: 2, privateObjectsStaged: 2, consentsRetained: 1, auditHistoryRetained: true } });
    const replay = await executeDeletionRequest(administratorId, execution, new Date("2026-10-23T16:00:00Z"));
    expect(replay).toMatchObject({ replayed: true, executedAt: new Date("2026-10-23T15:00:00Z"), providerRevocations: [] });
    await expect(readPrivateFile(evidenceKey)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readPrivateFile(photoKey)).rejects.toMatchObject({ code: "ENOENT" });
    const state = await pool.query(`select p.alias,p.participation_status,p.photo_storage_key,m.status,u.email,u.email_verified,(select count(*) from measurements where participant_id=$1) as measurements,(select count(*) from scoring_profiles where participant_id=$1) as profiles,(select count(*) from consent_events where participant_id=$1) as consents,(select count(*) from session where user_id=$2) as sessions,(select count(*) from account where user_id=$2) as accounts,(select count(*) from audit_events where entity_type='deletion_request' and entity_id=$3) as audits from participants p join memberships m on m.group_id=p.group_id and m.user_id=p.user_id join "user" u on u.id=p.user_id where p.id=$1`, [participantId, participantUserId, request.id]);
    expect(state.rows[0]).toMatchObject({ participation_status: "removed", photo_storage_key: null, status: "removed", email: `deleted+${participantUserId}@example.invalid`, email_verified: false, measurements: "0", profiles: "0", consents: "1", sessions: "0", accounts: "0", audits: "3" });
    const kept = await pool.query(`select (select count(*) from friendships where participant_low_id=$1 or participant_high_id=$1) as friendships,(select count(*) from friend_requests where sender_id=$1 or recipient_id=$1) as friend_requests,(select count(*) from roster_places where participant_id=$1) as roster_places,(select alias from participants where id=$1) as alias,(select participation_status from participants where id=$2) as friend_status`, [participantId, friendId]);
    const wearables = await pool.query(`select (select count(*) from device_connections where participant_id=$1) as connections,(select count(*) from marker_sources where participant_id=$1) as sources,(select count(*) from wearable_daily_values where participant_id=$1) as daily_values`, [participantId]);
    expect(wearables.rows[0]).toEqual({ connections: "0", sources: "0", daily_values: "0" });
    expect(kept.rows[0]).toEqual({ friendships: "0", friend_requests: "0", roster_places: "1", alias: `Deleted participant ${participantId.slice(0, 8)}`, friend_status: "active" });
    await pool.query(`delete from roster_places where season_id=$1`, [seasonId]);
    await pool.query(`delete from calculation_runs where id=$1`, [runId]);
    await pool.query(`delete from seasons where id=$1`, [seasonId]);
    await pool.query(`delete from scoring_configs where id=$1`, [configId]);
  });
});
