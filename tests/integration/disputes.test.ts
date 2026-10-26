import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("correction and dispute workflow", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const ownerId = randomUUID();
  const peerId = randomUUID();
  const reviewerId = randomUUID();
  const adminId = randomUUID();
  const participantId = randomUUID();
  const peerParticipantId = randomUUID();
  const measurementId = randomUUID();
  const peerMeasurementId = randomUUID();
  let disputeId: string;

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values
       ($1, 'Dispute Owner', $2, true), ($3, 'Dispute Peer', $4, true),
       ($5, 'Dispute Reviewer', $6, true), ($7, 'Dispute Admin', $8, true)`,
      [ownerId, `dispute-owner-${randomUUID()}@example.invalid`, peerId, `dispute-peer-${randomUUID()}@example.invalid`, reviewerId, `dispute-reviewer-${randomUUID()}@example.invalid`, adminId, `dispute-admin-${randomUUID()}@example.invalid`],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Dispute Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1,$2),($1,$3),($1,$4),($1,$5)`, [groupId, ownerId, peerId, reviewerId, adminId]);
    await pool.query(
      `insert into role_grants (group_id, user_id, role, granted_by) values
       ($1,$2,'participant',$4),($1,$3,'participant',$4),($1,$4,'reviewer',$4),($1,$5,'competition_admin',$5)`,
      [groupId, ownerId, peerId, reviewerId, adminId],
    );
    await pool.query(
      `insert into participants (id, group_id, user_id, alias, time_zone) values
       ($1,$2,$3,'Dispute Owner','Etc/UTC'),($4,$2,$5,'Dispute Peer','Etc/UTC')`,
      [participantId, groupId, ownerId, peerParticipantId, peerId],
    );
    await pool.query(
      `insert into measurements
       (id,group_id,participant_id,marker,source,source_event_id,payload_hash,original_payload,original_unit,normalized_payload,normalization_version,captured_at,method,provenance,created_by,idempotency_key)
       values ($1,$2,$3,'vo2_max','manual',$4,$5,'{"marker":"vo2_max","value":"40","unit":"ml/kg/min"}','ml/kg/min','{"value":"40"}','manual-v1',now(),'synthetic','self_reported',$6,$4),
              ($7,$2,$8,'vo2_max','manual',$9,$10,'{"marker":"vo2_max","value":"41","unit":"ml/kg/min"}','ml/kg/min','{"value":"41"}','manual-v1',now(),'synthetic','self_reported',$11,$9)`,
      [measurementId, groupId, participantId, `dispute:${measurementId}`, "a".repeat(64), ownerId, peerMeasurementId, peerParticipantId, `dispute:${peerMeasurementId}`, "b".repeat(64), peerId],
    );
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from dispute_events where dispute_id in (select id from disputes where group_id = $1)`, [groupId]);
    await pool.query(`delete from disputes where group_id = $1`, [groupId]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1,$2,$3,$4)`, [ownerId, peerId, reviewerId, adminId]);
    await pool.end();
  });

  it("lets a participant link only their own measurement", async () => {
    const { createOwnDispute } = await import("@/server/services/disputes");
    await expect(createOwnDispute(ownerId, {
      kind: "correction_request",
      measurementId: peerMeasurementId,
      subject: "Not my measurement",
      description: "This link must be rejected.",
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "invalid_measurement" }));
    const created = await createOwnDispute(ownerId, {
      kind: "correction_request",
      measurementId,
      subject: "Capture time needs correction",
      description: "The value is right but I entered the wrong capture time.",
      correlationId: randomUUID(),
    });
    disputeId = created.id;
    expect(created).toMatchObject({ state: "open" });
  });

  it("appends a reviewer response and administrator resolution without rewriting history", async () => {
    const { respondToDispute } = await import("@/server/services/disputes");
    await respondToDispute(reviewerId, {
      groupId, disputeId, action: "responded",
      message: "Please submit a corrected measurement with the actual capture time.", correlationId: randomUUID(),
    });
    await respondToDispute(adminId, {
      groupId, disputeId, action: "resolved",
      message: "Replacement received; the original remains in correction history.", correlationId: randomUUID(),
    }, new Date("2026-10-23T12:00:00Z"));

    const state = await pool.query(`select state, resolved_at from disputes where id = $1`, [disputeId]);
    expect(state.rows[0]).toEqual({ state: "resolved", resolved_at: new Date("2026-10-23T12:00:00Z") });
    const events = await pool.query(`select action, message from dispute_events where dispute_id = $1 order by created_at, id`, [disputeId]);
    expect(events.rows).toEqual([
      { action: "submitted", message: "The value is right but I entered the wrong capture time." },
      { action: "responded", message: "Please submit a corrected measurement with the actual capture time." },
      { action: "resolved", message: "Replacement received; the original remains in correction history." },
    ]);
    const audits = await pool.query(`select revision, action from audit_events where entity_type = 'dispute' and entity_id = $1 order by revision`, [disputeId]);
    expect(audits.rows).toEqual([
      { revision: 1, action: "dispute.submitted" },
      { revision: 2, action: "dispute.responded" },
      { revision: 3, action: "dispute.resolved" },
    ]);
    await expect(respondToDispute(reviewerId, {
      groupId, disputeId, action: "responded", message: "Cannot reopen implicitly", correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "already_resolved" }));
  });
});
