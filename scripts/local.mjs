import { execSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Runs the app for real use on this PC: settings from .env.local, a production build (lighter than `next dev`), and the job worker.
if (!existsSync(".env.local")) throw new Error("Create .env.local first (see docs/deployment-runbook.md, 'Running it on your own PC')");
process.loadEnvFile(".env.local");
const env = { ...process.env, NODE_ENV: "production" };
const port = env.PORT ?? "3001";
mkdirSync(env.PRIVATE_STORAGE_ROOT, { recursive: true, mode: 0o700 });

function run(command) {
  // On Windows pnpm is a .cmd shim, which only a shell can launch. The commands are fixed script names.
  execSync(command, { env, stdio: "inherit" });
}

run("pnpm db:migrate");

// Rebuild only when the code has changed since the last build, or when asked with --rebuild.
const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
const stamp = ".next/local-build-commit";
const built = existsSync(stamp) ? readFileSync(stamp, "utf8").trim() : "";
if (process.argv.includes("--rebuild") || built !== head) {
  run("pnpm build");
  writeFileSync(stamp, head);
}

const services = [
  spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", port], { env, stdio: "inherit" }),
  spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/server/jobs/worker.ts"], { env: { ...env, NODE_OPTIONS: "--conditions=react-server" }, stdio: "inherit" }),
];
console.log(`\nHealth Leaderboard: ${env.BETTER_AUTH_URL}  ·  emails: http://localhost:8025\n`);
const stop = () => { for (const service of services) if (service.exitCode === null) service.kill(); };
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
for (const [index, service] of services.entries()) service.once("exit", (code) => {
  if (code) console.error(`${index === 0 ? "web" : "worker"} stopped with exit code ${code}`);
  stop();
});
