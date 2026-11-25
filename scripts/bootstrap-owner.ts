import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

// Creates the one group and its owner on a fresh real-data deployment. Everyone else joins by invitation from the owner.
// Values come from the environment, or as arguments: pnpm owner:bootstrap "<group>" "<your name>" <email> "<password>".
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");
const [argGroup, argName, argEmail, argPassword] = process.argv.slice(2);
const fromArgs: Record<string, string | undefined> = { GROUP_NAME: argGroup, OWNER_NAME: argName, OWNER_EMAIL: argEmail, OWNER_PASSWORD: argPassword };
const required = (key: string) => {
  const value = (process.env[key] ?? fromArgs[key])?.trim();
  if (!value) throw new Error(`${key} is required`);
  return value;
};

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const groupName = required("GROUP_NAME");
const email = required("OWNER_EMAIL").toLowerCase();
const name = required("OWNER_NAME");
const password = required("OWNER_PASSWORD");
const timeZone = process.env.OWNER_TIME_ZONE?.trim() || "Europe/London";
const policyVersion = process.env.PRIVACY_NOTICE_VERSION?.trim() || "v1";
if (password.length < 12) throw new Error("OWNER_PASSWORD must be at least 12 characters");

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const db = await pool.connect();
  try {
    await db.query("begin");
    const existing = await db.query(`select 1 from groups limit 1`);
    if (existing.rowCount) throw new Error("A group already exists; the owner has already been set up");
    const groupId = randomUUID(), userId = randomUUID();
    await db.query(`insert into groups (id,name,policy_version) values ($1,$2,$3)`, [groupId, groupName, policyVersion]);
    await db.query(`insert into "user" (id,name,email,email_verified) values ($1,$2,$3,true)`, [userId, name, email]);
    await db.query(`insert into account (id,account_id,provider_id,user_id,password,updated_at) values ($1,$2::text,'credential',$2::uuid,$3,now())`, [randomUUID(), userId, await hashPassword(password)]);
    await db.query(`insert into memberships (group_id,user_id) values ($1,$2)`, [groupId, userId]);
    for (const role of ["participant", "reviewer", "competition_admin", "product_owner"]) {
      await db.query(`insert into role_grants (group_id,user_id,role,granted_by) values ($1,$2,$3::group_role,$2)`, [groupId, userId, role]);
    }
    // The owner competes too; they agree to the privacy note and enter their profile on first sign-in like everyone else.
    await db.query(`insert into participants (group_id,user_id,alias,time_zone) values ($1,$2,$3,$4)`, [groupId, userId, name, timeZone]);
    await db.query("commit");
    console.log(`Group "${groupName}" created. Sign in as ${email}, then invite your friends from Admin → Members.`);
  } catch (error) { await db.query("rollback"); throw error; }
  finally { db.release(); await pool.end(); }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
