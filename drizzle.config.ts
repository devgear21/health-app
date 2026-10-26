import { defineConfig } from "drizzle-kit";

if (!process.env.MIGRATION_DATABASE_URL) {
  throw new Error("MIGRATION_DATABASE_URL is required for migration commands");
}

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/server/db/schema.ts", "./src/server/db/auth-schema.ts"],
  out: "./drizzle",
  dbCredentials: { url: process.env.MIGRATION_DATABASE_URL },
  strict: true,
});
