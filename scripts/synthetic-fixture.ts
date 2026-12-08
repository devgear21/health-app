// Fixed identities of the local synthetic fixture, and the reset that removes exactly that fixture.
import type pg from "pg";

export const fixture = {
  group: "00000000-0000-4000-8000-000000000001",
  tester: "00000000-0000-4000-8000-000000000010",
  testerAccount: "00000000-0000-4000-8000-000000000011",
};
export const participantId = (n: number) => `10000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;
/** User accounts for the synthetic friends; number 1 is the tester's own account. */
export const peerUserId = (n: number) => `20000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;
export const peerEmail = (n: number) => `synthetic-${n.toString().padStart(2, "0")}@example.invalid`;

/** Removes only the fixed synthetic group and its users; no broad truncate. Run inside a transaction. */
export async function resetSyntheticFixture(db: pg.PoolClient) {
  const group = fixture.group;
  const users = [fixture.tester, ...Array.from({ length: 99 }, (_, index) => peerUserId(index + 2))];
  const seasonIds = `(select id from seasons where group_id=$1)`;
  const runIds = `(select id from calculation_runs where season_id in ${seasonIds})`;
  await db.query(`update seasons set current_publication_id=null where group_id=$1`, [group]);
  await db.query(`delete from jobs where type='season_calculation' and payload->>'runId' in (select id::text from calculation_runs where season_id in ${seasonIds})`, [group]);
  await db.query(`delete from badge_awards where run_id in ${runIds}`, [group]);
  await db.query(`delete from participant_notices where season_id in ${seasonIds}`, [group]);
  await db.query(`delete from publications where season_id in ${seasonIds}`, [group]);
  await db.query(`delete from score_snapshots where run_id in ${runIds}`, [group]);
  await db.query(`delete from calculation_runs where season_id in ${seasonIds}`, [group]);
  await db.query(`delete from roster_places where season_id in ${seasonIds} or participant_id in (select id from participants where group_id=$1)`, [group]);
  await db.query(`delete from seasons where group_id=$1`, [group]);
  await db.query(`delete from dispute_events where dispute_id in (select id from disputes where group_id=$1)`, [group]);
  await db.query(`delete from disputes where group_id=$1`, [group]);
  await db.query(`delete from deletion_requests where group_id=$1`, [group]);
  await db.query(`delete from evidence_files where group_id=$1`, [group]);
  await db.query(`delete from evidence_reviews where measurement_id in (select id from measurements where group_id=$1)`, [group]);
  await db.query(`delete from import_rows where batch_id in (select id from import_batches where group_id=$1)`, [group]);
  await db.query(`delete from import_batches where group_id=$1`, [group]);
  await db.query(`update measurements set supersedes_id=null where group_id=$1`, [group]);
  await db.query(`delete from measurements where group_id=$1`, [group]);
  await db.query(`delete from scoring_profiles where participant_id in (select id from participants where group_id=$1)`, [group]);
  await db.query(`delete from consent_events where participant_id in (select id from participants where group_id=$1)`, [group]);
  await db.query(`delete from invitations where group_id=$1`, [group]);
  await db.query(`delete from authorization_failures where group_id=$1 or user_id=any($2::uuid[])`, [group, users]);
  await db.query(`delete from audit_events where actor_id=any($2::uuid[]) or metadata->>'groupId'=$1`, [group, users]);
  await db.query(`delete from outbox where recipient_email like 'synthetic-%@example.invalid' or recipient_email=(select email from "user" where id=$1)`, [fixture.tester]);
  await db.query(`delete from session where user_id=any($1::uuid[])`, [users]);
  await db.query(`delete from role_grants where group_id=$1`, [group]);
  await db.query(`delete from friend_requests where group_id=$1`, [group]);
  await db.query(`delete from friendships where group_id=$1`, [group]);
  for (const table of ["wearable_daily_values", "marker_sources", "device_connections"]) {
    await db.query(`delete from ${table} where participant_id in (select id from participants where group_id=$1)`, [group]);
  }
  await db.query(`delete from participants where group_id=$1`, [group]);
  await db.query(`delete from memberships where group_id=$1`, [group]);
  await db.query(`delete from scoring_configs where group_id=$1`, [group]);
  await db.query(`delete from account where user_id=any($1::uuid[])`, [users]);
  await db.query(`delete from groups where id=$1`, [group]);
  await db.query(`delete from "user" where id=any($1::uuid[])`, [users]);
}
