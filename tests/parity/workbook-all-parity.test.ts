import { describe, expect, it } from "vitest";
import fixture from "../../fixtures/legacy-workbook-v1.json";
import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { scoreParticipant, type MarkerEvidence } from "@/domain/scoring/engine";
import { scoreBloodPressure, scoreBodyFat, scoreHba1c, scoreVo2, scoreWaistHeight, type ScoreResult } from "@/domain/scoring/markers";
import { scoreProgress, selectImprovement } from "@/domain/scoring/progress";
import { rankCompetition } from "@/domain/scoring/ranking";
import { combineSleepScores, scoreSleepConsistency, scoreSleepDuration } from "@/domain/scoring/sleep";

type Cell = { cell: string; formula: string | null; value: unknown };
const cells = (sheet: string) => new Map((fixture.sheets[sheet as keyof typeof fixture.sheets] as Cell[]).map((cell) => [cell.cell, cell]));
const inputs = cells("Score Inputs");
const calculations = cells("Calculations");
const v = (map: Map<string, Cell>, address: string): unknown => map.get(address)?.value;
const n = (map: Map<string, Cell>, address: string): number | null => typeof v(map, address) === "number" ? v(map, address) as number : null;
const s = (map: Map<string, Cell>, address: string): string => String(v(map, address) ?? "");
const numeric = (result: ScoreResult): number | null => result.status === "eligible" ? Number(result.score) : null;

const targetFor = (sex: string, band: string): string => ({
  Male: { "20-29": "51.1", "30-39": "48.3", "40-49": "46.4", "50-59": "43.4", "60-69": "39.5", "70-79": "36.7" },
  Female: { "20-29": "43.9", "30-39": "42.4", "40-49": "39.7", "50-59": "36.7", "60-69": "33", "70-79": "30.9" },
} as Record<string, Record<string, string>>)[sex]![band]!;

const bodyAnchors = (sex: string, age: number) => {
  const band = age < 40 ? "20-39" : age < 60 ? "40-59" : "60-79";
  const table: Record<string, Record<string, [string, string, string]>> = {
    Male: { "20-39": ["8", "20", "25"], "40-59": ["11", "22", "28"], "60-79": ["13", "25", "30"] },
    Female: { "20-39": ["21", "33", "39"], "40-59": ["23", "34", "40"], "60-79": ["24", "36", "42"] },
  };
  const [lower, upper, outer] = table[sex]![band]!;
  return { lower, upper, outer };
};

function markerScore(row: number, primaryColumn: "J" | "L", secondaryColumn: "K" | "M"): number | null {
  const primary = n(inputs, `${primaryColumn}${row}`);
  if (primary === null) return null;
  const marker = s(inputs, `H${row}`);
  const secondary = n(inputs, `${secondaryColumn}${row}`);
  switch (marker) {
    case "VO2 max": return numeric(scoreVo2(String(primary), targetFor(s(inputs, `F${row}`), s(inputs, `E${row}`))));
    case "Waist-to-height": return numeric(scoreWaistHeight(String(primary), String(n(inputs, `G${row}`))));
    case "HbA1c": return numeric(scoreHba1c(String(primary), { withinLabRange: true, reliable: true }));
    case "Blood pressure": return secondary === null ? null : numeric(scoreBloodPressure(String(primary), String(secondary)));
    case "Body fat": return numeric(scoreBodyFat(String(primary), bodyAnchors(s(inputs, `F${row}`), Number(n(inputs, `D${row}`)))));
    case "Sleep": return secondary === null ? null : Number(combineSleepScores(scoreSleepDuration(primary), scoreSleepConsistency(secondary)));
    default: throw new Error(`Unknown workbook marker ${marker}`);
  }
}

const config: ScoringConfig = {
  version: "legacy-workbook-v1", state: "draft", activation: "simulation_only", approvalsComplete: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", blood_pressure: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "blood_pressure", "body_fat", "sleep"],
  healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
};
const markerKey: Record<string, MarkerKey> = { "VO2 max": "vo2", "Waist-to-height": "waist_height", HbA1c: "hba1c", "Blood pressure": "blood_pressure", "Body fat": "body_fat", Sleep: "sleep" };

describe("legacy-workbook-v1 full marker parity", () => {
  it("matches every numeric marker cell except explicitly registered policy discrepancies", () => {
    const intentional: string[] = [];
    let compared = 0;
    for (let row = 8; row <= 188; row += 1) {
      for (const [primary, secondary, expectedColumn] of [["J", "K", "R"], ["L", "M", "S"]] as const) {
        const expected = n(inputs, `${expectedColumn}${row}`);
        if (expected === null) continue;
        const actual = markerScore(row, primary, secondary);
        const marker = s(inputs, `H${row}`);
        const primaryValue = n(inputs, `${primary}${row}`)!;
        const knownDifference = (marker === "Sleep" && primaryValue >= 6 && primaryValue < 7)
          || (marker === "HbA1c" && primaryValue >= 6.5)
          || (marker === "Blood pressure" && (primaryValue < 90 || Number(n(inputs, `${secondary}${row}`)) < 60));
        if (knownDifference) {
          intentional.push(`${expectedColumn}${row}`);
          expect(actual === null || Math.abs(actual - expected) > 1e-8).toBe(true);
        } else {
          expect(actual, `${expectedColumn}${row}`).not.toBeNull();
          expect(actual!, `${expectedColumn}${row}`).toBeCloseTo(expected, 8);
          compared += 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(300);
    expect(intentional.length).toBeGreaterThan(0);
  });

  it("matches every eligible row's three progress and improvement formula candidates", () => {
    let compared = 0;
    for (let row = 8; row <= 188; row += 1) {
      const baseline = n(inputs, `R${row}`); const current = n(inputs, `S${row}`);
      if (baseline === null || current === null || s(inputs, `P${row}`) !== "eligible" || s(inputs, `Q${row}`) === "Yes") continue;
      const maintenance = n(inputs, `X${row}`) === 1;
      for (const [mode, progressColumn, improvementColumn] of [["protected", "U", "Z"], ["capped", "V", "AA"], ["original", "W", "AB"]] as const) {
        const progress = scoreProgress(String(baseline), String(current), mode, "20");
        expect(Number(progress), `${progressColumn}${row}`).toBeCloseTo(n(inputs, `${progressColumn}${row}`)!, 8);
        expect(Number(selectImprovement(progress, maintenance, "25")), `${improvementColumn}${row}`).toBeCloseTo(n(inputs, `${improvementColumn}${row}`)!, 8);
        compared += 2;
      }
    }
    expect(compared).toBeGreaterThan(800);
  });
});

describe("legacy-workbook-v1 participant total parity", () => {
  it("matches every official participant's health, selected improvement and overall totals", () => {
    let official = 0;
    const rankInputs = { overall: [] as { participantId: string; score: string }[], health: [] as { participantId: string; score: string }[], improvement: [] as { participantId: string; score: string }[] };
    for (let calculationRow = 8; calculationRow <= 37; calculationRow += 1) {
      const participantId = s(calculations, `A${calculationRow}`);
      const baseline: Partial<Record<MarkerKey, MarkerEvidence>> = {};
      const current: Partial<Record<MarkerKey, MarkerEvidence>> = {};
      for (let row = 8; row <= 187; row += 1) {
        if (s(inputs, `B${row}`) !== participantId || n(inputs, `AJ${row}`) !== 1) continue;
        const key = markerKey[s(inputs, `H${row}`)]!;
        const common = { selectedIds: [s(inputs, `A${row}`)], eligibility: "eligible" as const, comparable: true, reasons: [] };
        baseline[key] = { ...common, score: String(n(inputs, `R${row}`)), maintenanceEligible: false };
        current[key] = { ...common, score: String(n(inputs, `S${row}`)), maintenanceEligible: n(inputs, `X${row}`) === 1 };
      }
      const result = scoreParticipant({ config, baseline, current });
      if (s(calculations, `F${calculationRow}`) === "Official") {
        expect(result.status, participantId).toBe("eligible");
        expect(Number(result.healthScore), participantId).toBeCloseTo(n(calculations, `G${calculationRow}`)!, 8);
        expect(Number(result.improvementScore), participantId).toBeCloseTo(n(calculations, `K${calculationRow}`)!, 8);
        expect(Number(result.overallScore), participantId).toBeCloseTo(n(calculations, `L${calculationRow}`)!, 8);
        for (const [mode, column] of [["protected", "H"], ["capped", "I"], ["original", "J"]] as const) {
          const candidate = scoreParticipant({ config: { ...config, progressMode: mode }, baseline, current });
          expect(Number(candidate.improvementScore), `${participantId}:${mode}`).toBeCloseTo(n(calculations, `${column}${calculationRow}`)!, 8);
        }
        rankInputs.overall.push({ participantId, score: result.overallScore! });
        rankInputs.health.push({ participantId, score: result.healthScore! });
        rankInputs.improvement.push({ participantId, score: result.improvementScore! });
        official += 1;
      } else {
        expect(result.status, participantId).toBe("provisional");
        expect(result.overallScore).toBeNull();
      }
    }
    expect(official).toBeGreaterThan(20);
    for (const [metric, column] of [["overall", "M"], ["health", "N"], ["improvement", "O"]] as const) {
      for (const ranked of rankCompetition(rankInputs[metric])) {
        const row = Array.from({ length: 30 }, (_, index) => index + 8).find((candidate) => s(calculations, `A${candidate}`) === ranked.participantId)!;
        expect(ranked.rank, `${ranked.participantId}:${metric}`).toBe(n(calculations, `${column}${row}`));
      }
    }
  });
});
