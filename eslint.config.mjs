import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Measurement kinds whose scored marker has a different name (see sourceMarkers in src/domain/policies/markers.ts).
const renamedKinds = "/vo2_max|waist_circumference/";
const markerKindMessage =
  "Measurement kinds vo2_max and waist_circumference are not scored markers. Use sourceMarkers, logReadingHref or scoredMarkerFor from @/domain/policies/markers.";

// Timestamp text with different UTC offsets sorts out of time order ("08:00+05:00" is 03:00Z but sorts after "04:00Z").
const timestampTextSort = {
  selector: "CallExpression[callee.property.name='localeCompare'][callee.object.property.name=/^(capturedAt|submittedAt)$/]",
  message: "Timestamps with different UTC offsets sort wrongly as text. Compare Date.parse instants, e.g. byCapturedInstant from @/domain/evidence/selection.",
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // The snapshot scripts are plain CommonJS run directly by Node, so require() is how they import.
  { files: ["scripts/snapshot/**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  { files: ["**/*.{ts,tsx}"], rules: { "no-restricted-syntax": ["error", timestampTextSort] } },
  // Scored markers vo2 and waist_height are stored as the measurement kinds vo2_max and waist_circumference.
  // Pages copied that mapping inline and the dashboard missed it, so UI code must go through the shared helpers.
  // The log form (src/app/measurements/new) works with measurement kinds directly and is exempt.
  {
    files: ["src/app/**/*.{ts,tsx}", "src/ui/**/*.{ts,tsx}"],
    ignores: ["src/app/measurements/new/**"],
    rules: {
      // Replaces the block above for these files, so it repeats timestampTextSort.
      "no-restricted-syntax": [
        "error",
        timestampTextSort,
        { selector: `Literal[value=${renamedKinds}]`, message: markerKindMessage },
        { selector: `TemplateElement[value.raw=${renamedKinds}]`, message: markerKindMessage },
      ],
    },
  },
  globalIgnores([".next/**", "coverage/**", "playwright-report/**", ".claude/**"]),
]);
