import { execSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

// Start command for Render (see render.yaml): settings come from the service's environment, not .env.local.
// Migrates, then runs the web server and the job worker side by side in one service,
// so both share the one persistent disk that holds evidence uploads.
const env = { ...process.env, NODE_ENV: "production" };

// render.yaml links RENDER_DATABASE_URL to the Render database. The app insists on TLS, and the pg driver
// treats plain sslmode=require as verify-full, which Render's certificate fails; libpq-compatible require
// encrypts without verifying the certificate. Explicit DATABASE_URL / MIGRATION_DATABASE_URL still win.
if (env.RENDER_DATABASE_URL) {
  const url = new URL(env.RENDER_DATABASE_URL);
  if (!url.searchParams.has("sslmode")) {
    url.searchParams.set("sslmode", "require");
    url.searchParams.set("uselibpqcompat", "true");
  }
  env.DATABASE_URL ??= url.toString();
  env.MIGRATION_DATABASE_URL ??= url.toString();
}

const port = env.PORT ?? "10000";
if (!env.PRIVATE_STORAGE_ROOT) throw new Error("PRIVATE_STORAGE_ROOT is not set");
mkdirSync(env.PRIVATE_STORAGE_ROOT, { recursive: true, mode: 0o700 });

execSync("pnpm db:migrate", { env, stdio: "inherit" });

const services = [
  spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", port], { env, stdio: "inherit" }),
  spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/server/jobs/worker.ts"], { env: { ...env, NODE_OPTIONS: "--conditions=react-server" }, stdio: "inherit" }),
];
const stop = () => { for (const service of services) if (service.exitCode === null) service.kill(); };
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
// If either process dies, stop both and exit non-zero so Render restarts the service.
for (const [index, service] of services.entries()) service.once("exit", (code) => {
  console.error(`${index === 0 ? "web" : "worker"} stopped with exit code ${code}`);
  stop();
  process.exitCode = code || 1;
});
