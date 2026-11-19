import { describe, expect, it } from "vitest";
import type { ScoringConfig } from "@/domain/policies/config";
import { withoutBodyFat } from "@/domain/policies/config";
import { scoreParticipant, type MarkerEvidence } from "@/domain/scoring/engine";

const base: ScoringConfig = {
  version: "matrix", state: "draft", activation: "simulation_only", approvalsComplete: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"],
  healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
};
const evidence = (score: string): MarkerEvidence => ({ selectedIds: ["fixture"], score, eligibility: "eligible", comparable: true, maintenanceEligible: true, reasons: [] });

describe("36-configuration comparison harness", () => {
  it("evaluates formula x maintenance x body-fat x sleep mode without rewriting inputs", () => {
    const outputs = [];
    for (const progressMode of ["protected", "capped", "original"] as const) {
      for (const maintenanceCredit of ["0", "25", "50"]) {
        for (const includeBodyFat of [true, false]) {
          for (const sleepMode of ["combined", "duration-only"] as const) {
            let config = { ...base, progressMode, maintenanceCredit, version: `${progressMode}-${maintenanceCredit}-${includeBodyFat}-${sleepMode}` };
            if (!includeBodyFat) config = withoutBodyFat(config);
            const baseline = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("60")])) as never;
            const current = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence(marker === "sleep" && sleepMode === "combined" ? "76.5" : "85")])) as never;
            const result = scoreParticipant({ config, baseline, current });
            expect(result.status).toBe("eligible");
            const sleepWeight = Number(config.weights.sleep);
            const sleepScore = sleepMode === "combined" ? 76.5 : 85;
            const expectedHealth = 85 + ((sleepScore - 85) * sleepWeight / 100);
            const denominator = progressMode === "capped" ? 20 : 40;
            const markerProgress = Math.min(100, 25 / denominator * 100);
            const sleepProgress = Math.min(100, Math.max(0, (sleepScore - 60) / denominator * 100));
            const credit = Number(maintenanceCredit);
            const expectedImprovement = Math.max(markerProgress, credit) * (100 - sleepWeight) / 100 + Math.max(sleepProgress, credit) * sleepWeight / 100;
            const expectedOverall = expectedHealth * 0.7 + expectedImprovement * 0.3;
            expect(Number(result.healthScore), `${config.version}:health`).toBeCloseTo(expectedHealth, 9);
            expect(Number(result.improvementScore), `${config.version}:improvement`).toBeCloseTo(expectedImprovement, 9);
            expect(Number(result.overallScore), `${config.version}:overall`).toBeCloseTo(expectedOverall, 9);
            outputs.push({ key: config.version, overall: result.overallScore });
          }
        }
      }
    }
    expect(outputs).toHaveLength(36);
    expect(new Set(outputs.map((output) => output.key))).toHaveLength(36);
  });
});
