import { defineConfig, mergeConfig } from "vitest/config";

import { applyLocalTestEnv } from "./tests/helpers/local-env";
import base from "./vitest.config";

applyLocalTestEnv({
  baseUrl: "http://localhost:3000",
  storageName: "health-app-simulation",
  authSecret: "simulation-run-testing-secret-not-for-production-use",
  extra: { RUN_DB_TESTS: "1", NODE_ENV: "test" },
});

export default mergeConfig(base, defineConfig({
  test: {
    include: ["tests/simulation/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**"],
    testTimeout: 300_000,
    hookTimeout: 300_000,
    fileParallelism: false,
  },
}));
