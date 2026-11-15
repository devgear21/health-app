import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, mergeConfig } from "vitest/config";

import base from "./vitest.config";

// Defaults match compose.yml so `pnpm test:simulation` works without a shell-specific env prefix.
const localDefaults: Record<string, string> = {
  RUN_DB_TESTS: "1",
  NODE_ENV: "test",
  DEPLOYMENT_ENVIRONMENT: "local",
  APP_BASE_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://health_app:local_app_only@localhost:5432/health_app",
  MIGRATION_DATABASE_URL: "postgresql://health_migrator:local_migrator_only@localhost:5432/health_app",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "simulation-run-testing-secret-not-for-production-use",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1025",
  SMTP_SECURE: "false",
  MAIL_FROM: "health@example.invalid",
  PRIVACY_NOTICE_VERSION: "draft-v0.1",
  PRIVATE_STORAGE_ROOT: join(tmpdir(), "health-app-simulation", "evidence"),
  UPLOAD_MAX_BYTES: "10485760",
  OFFICIAL_ACTIVATION_ENABLED: "false",
  APP_DATA_MODE: "synthetic",
  LOG_LEVEL: "warn",
};
for (const [key, value] of Object.entries(localDefaults)) process.env[key] ??= value;

export default mergeConfig(base, defineConfig({
  test: {
    include: ["tests/simulation/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**"],
    testTimeout: 300_000,
    hookTimeout: 300_000,
    fileParallelism: false,
  },
}));
