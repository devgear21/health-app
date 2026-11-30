import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

// Auth links must point at the port Next actually listens on, so set PORT if 3000 is taken.
const port = process.env.PORT ?? "3000";
const env = {
  ...process.env,
  NODE_ENV: "development", DEPLOYMENT_ENVIRONMENT: "local", APP_BASE_URL: `http://localhost:${port}`,
  BETTER_AUTH_URL: `http://localhost:${port}`,
  // The ngrok tunnel may sign in too; point it at this port (`ngrok http 3000`).
  TRUSTED_ORIGINS: process.env.TRUSTED_ORIGINS ?? "https://tusk-casually-landowner.ngrok-free.dev",
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "local-synthetic-secret-change-before-any-shared-deployment",
  DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://health_app:local_app_only@localhost:5432/health_app",
  MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL ?? "postgresql://health_migrator:local_migrator_only@localhost:5432/health_app",
  APP_DATA_MODE: "synthetic", OFFICIAL_ACTIVATION_ENABLED: "false", PRIVACY_NOTICE_VERSION: "draft-v0.1",
  PRIVATE_STORAGE_ROOT: process.env.PRIVATE_STORAGE_ROOT ?? path.join(os.tmpdir(), "health-app-synthetic", "evidence"),
  SMTP_HOST: process.env.SMTP_HOST ?? "localhost", SMTP_PORT: process.env.SMTP_PORT ?? "1025",
  SMTP_SECURE: "false", MAIL_FROM: "health@example.invalid",
  WATCHPACK_POLLING: process.env.WATCHPACK_POLLING ?? "true",
};
mkdirSync(env.PRIVATE_STORAGE_ROOT, { recursive: true, mode: 0o700 });

function run(command, args) {
  return new Promise((resolve, reject) => {
    // On Windows pnpm is a .cmd shim, which spawn can only launch through a shell. The arguments are fixed script names.
    const child = process.platform === "win32"
      ? spawn([command, ...args].join(" "), { env, stdio: "inherit", shell: true })
      : spawn(command, args, { env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code, signal) => code === 0 ? resolve() : reject(new Error(`${command} exited with ${signal ?? code}`)));
  });
}

function start(command, args, serviceEnv = env) {
  return spawn(command, args, { env: serviceEnv, stdio: "inherit" });
}

async function runServices() {
  const services = [
    start(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--webpack", "--port", port]),
    start(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/server/jobs/worker.ts"], { ...env, NODE_OPTIONS: "--conditions=react-server" }),
  ];
  let stopping = false;
  const stop = (signal = "SIGTERM") => {
    if (stopping) return;
    stopping = true;
    for (const service of services) if (!service.killed) service.kill(signal);
  };
  process.once("SIGINT", () => stop("SIGINT"));
  process.once("SIGTERM", () => stop("SIGTERM"));
  const outcome = await Promise.race(services.map((service, index) => new Promise((resolve, reject) => {
    service.once("error", reject);
    service.once("exit", (code, signal) => resolve({ index, code, signal }));
  })));
  const requestedStop = stopping;
  stop();
  await Promise.allSettled(services.map((service) => new Promise((resolve) => service.exitCode !== null || service.signalCode !== null ? resolve() : service.once("exit", resolve))));
  if (!requestedStop) {
    throw new Error(`${outcome.index === 0 ? "web" : "worker"} service exited with ${outcome.signal ?? outcome.code}`);
  }
}

await run("pnpm", ["db:migrate"]);
await run("pnpm", ["db:seed:synthetic"]);
// Webpack's watcher is more tolerant of constrained local/container file-watch limits.
await runServices();
