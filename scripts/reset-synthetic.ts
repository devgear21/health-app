import pg from "pg";

import { resetSyntheticFixture } from "./synthetic-fixture";

if (process.env.APP_DATA_MODE !== "synthetic") throw new Error("Synthetic reset requires APP_DATA_MODE=synthetic");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const db = await pool.connect();
  try {
    await db.query("begin");
    await resetSyntheticFixture(db);
    await db.query("commit");
    console.log("Removed only the fixed synthetic fixture; no broad truncate was used.");
  } catch (error) { await db.query("rollback"); throw error; }
  finally { db.release(); await pool.end(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
