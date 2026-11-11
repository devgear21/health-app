import pg from "pg";

if (process.env.APP_DATA_MODE !== "synthetic") throw new Error("Synthetic reset requires APP_DATA_MODE=synthetic");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

const groupId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000010";

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query(`update seasons set current_publication_id=null where group_id=$1`, [groupId]);
    await db.query(`delete from badge_awards where run_id in (select r.id from calculation_runs r join seasons s on s.id=r.season_id where s.group_id=$1)`, [groupId]);
    await db.query(`delete from publications where season_id in (select id from seasons where group_id=$1)`, [groupId]);
    await db.query(`delete from score_snapshots where run_id in (select r.id from calculation_runs r join seasons s on s.id=r.season_id where s.group_id=$1)`, [groupId]);
    await db.query(`delete from calculation_runs where season_id in (select id from seasons where group_id=$1)`, [groupId]);
    await db.query(`delete from seasons where group_id=$1`, [groupId]);
    await db.query(`delete from dispute_events where dispute_id in (select id from disputes where group_id=$1)`, [groupId]);
    await db.query(`delete from disputes where group_id=$1`, [groupId]);
    await db.query(`delete from deletion_requests where group_id=$1`, [groupId]);
    await db.query(`delete from evidence_files where group_id=$1`, [groupId]);
    await db.query(`delete from evidence_reviews where measurement_id in (select id from measurements where group_id=$1)`, [groupId]);
    await db.query(`delete from import_rows where batch_id in (select id from import_batches where group_id=$1)`, [groupId]);
    await db.query(`delete from import_batches where group_id=$1`, [groupId]);
    await db.query(`delete from measurements where group_id=$1`, [groupId]);
    await db.query(`delete from scoring_profiles where participant_id in (select id from participants where group_id=$1)`, [groupId]);
    await db.query(`delete from consent_events where participant_id in (select id from participants where group_id=$1)`, [groupId]);
    await db.query(`delete from invitations where group_id=$1`, [groupId]);
    await db.query(`delete from authorization_failures where group_id=$1 or user_id=$2`, [groupId, userId]);
    await db.query(`delete from audit_events where actor_id=$2 or metadata->>'groupId'=$1`, [groupId, userId]);
    await db.query(`delete from session where user_id=$1`, [userId]);
    await db.query(`delete from role_grants where group_id=$1`, [groupId]);
    await db.query(`delete from participants where group_id=$1`, [groupId]);
    await db.query(`delete from memberships where group_id=$1`, [groupId]);
    await db.query(`delete from scoring_configs where group_id=$1`, [groupId]);
    await db.query(`delete from account where user_id=$1`, [userId]);
    await db.query(`delete from groups where id=$1`, [groupId]);
    await db.query(`delete from "user" where id=$1`, [userId]);
    await db.query("commit");
    console.log("Removed only the fixed synthetic fixture; no broad truncate was used.");
  } catch (error) { await db.query("rollback"); throw error; }
  finally { db.release(); await pool.end(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
