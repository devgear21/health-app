import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // The snapshot scripts are plain CommonJS run directly by Node, so require() is how they import.
  { files: ["scripts/snapshot/**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  globalIgnores([".next/**", "coverage/**", "playwright-report/**", ".claude/**"]),
]);
