import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/server/env";
import * as authSchema from "./auth-schema";
import * as schema from "./schema";

const pool = new Pool({ connectionString: env.DATABASE_URL, max: 10 });
export const db = drizzle(pool, { schema: { ...schema, ...authSchema } });

/** A transaction handle, for helpers that run inside the caller's `db.transaction`. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
