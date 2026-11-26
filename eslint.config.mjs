import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Measurement kinds whose scored marker has a different name (see sourceMarkers in src/domain/policies/markers.ts).
const renamedKinds = "/vo2_max|waist_circumference/";
const markerKindMessage =
  "Measurement kinds vo2_max and waist_circumference are not scored markers. Use sourceMarkers, logReadingHref or scoredMarkerFor from @/domain/policies/markers.";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // The snapshot scripts are plain CommonJS run directly by Node, so require() is how they import.
  { files: ["scripts/snapshot/**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  // Scored markers vo2 and waist_height are stored as the measurement kinds vo2_max and waist_circumference.
  // Pages copied that mapping inline and the dashboard missed it, so UI code must go through the shared helpers.
  // The log form (src/app/measurements/new) works with measurement kinds directly and is exempt.
  {
    files: ["src/app/**/*.{ts,tsx}", "src/ui/**/*.{ts,tsx}"],
    ignores: ["src/app/measurements/new/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=${renamedKinds}]`, message: markerKindMessage },
        { selector: `TemplateElement[value.raw=${renamedKinds}]`, message: markerKindMessage },
      ],
    },
  },
  globalIgnores([".next/**", "coverage/**", "playwright-report/**", ".claude/**"]),
]);
