import { defineConfig, mergeConfig } from "vitest/config";

import { applyLocalTestEnv } from "./tests/helpers/local-env";
import base from "./vitest.config";

// PostgreSQL, Mailpit and private storage from compose.yml, so `pnpm test:integration` works without an env prefix.
applyLocalTestEnv({
  baseUrl: "http://localhost:3000",
  storageName: "health-app-integration",
  authSecret: "integration-testing-secret-not-for-production-use",
  extra: { RUN_DB_TESTS: "1", NODE_ENV: "test" },
});

export default mergeConfig(base, defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
  },
}));
