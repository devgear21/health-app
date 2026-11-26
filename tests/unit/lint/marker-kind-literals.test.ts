import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Pins the marker-kind rule in eslint.config.mjs.
const eslint = new ESLint({ cwd: process.cwd() });
const inlineVo2KindMapping = 'export const href = (marker: string) => `/measurements/new?marker=${marker === "vo2" ? "vo2_max" : marker}`;\n';

async function markerKindMessages(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === "no-restricted-syntax").map((m) => m.message);
}

describe("marker-kind literals lint rule", { timeout: 30_000 }, () => {
  it.each(["src/app/progress/page.tsx", "src/ui/example.tsx"])("rejects a hand-written mapping in %s", async (file) => {
    const messages = await markerKindMessages(inlineVo2KindMapping, file);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/sourceMarkers/);
    expect(messages[0]).toMatch(/logReadingHref/);
    expect(messages[0]).toMatch(/scoredMarkerFor/);
    expect(messages[0]).toMatch(/@\/domain\/policies\/markers/);
  });

  it("rejects waist_circumference too, including inside a template string", async () => {
    const messages = await markerKindMessages('export const a = "waist_circumference";\nexport const b = `/measurements/new?marker=waist_circumference`;\n', "src/app/dashboard/page.tsx");
    expect(messages).toHaveLength(2);
  });

  it.each(["src/app/measurements/new/page.tsx", "src/domain/policies/markers.ts", "src/contracts/example.ts", "src/server/example.ts"])("allows measurement kinds in %s", async (file) => {
    expect(await markerKindMessages(inlineVo2KindMapping, file)).toEqual([]);
  });
});
