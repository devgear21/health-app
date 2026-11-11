import { describe, expect, it } from "vitest";
import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { scoreParticipant, type MarkerEvidence } from "@/domain/scoring/engine";

const config: ScoringConfig = {
  version: "draft-v1", state: "draft", activation: "simulation_only", approvalsComplete: false,
  weights: { vo2: "29.411764705882", waist_height: "23.529411764706", hba1c: "17.647058823529", blood_pressure: "17.647058823529", body_fat: "0", sleep: "11.764705882354" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "blood_pressure", "sleep"],
  healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
};
const evidence = (score: string, ids: string[], maintenanceEligible = false): MarkerEvidence => ({ selectedIds: ids, score, eligibility: "eligible", comparable: true, maintenanceEligible, reasons: [] });

describe("SCR-03 through SCR-10 participant engine", () => {
  it("returns a complete trace and weighted totals without display rounding", () => {
    const baseline = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("50", [`b-${marker}`])])) as never;
    const current = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("60", [`c-${marker}`])])) as never;
    const result = scoreParticipant({ config, baseline, current });
    expect(result.status).toBe("eligible");
    expect(result.healthScore).toBe("60");
    expect(result.improvementScore).toBe("20");
    expect(result.overallScore).toBe("48");
    expect(result.markers.vo2).toMatchObject({ baselineScore: "50", currentScore: "60", rawChange: "10", protectedProgress: "20", selectedImprovement: "20", baselineSelectedIds: ["b-vo2"], currentSelectedIds: ["c-vo2"] });
  });

  it("returns null totals and reasons when required evidence is missing instead of zero or personal reweighting", () => {
    const baseline = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("50", [`b-${marker}`])])) as never;
    const current = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("60", [`c-${marker}`])])) as Partial<Record<MarkerKey, MarkerEvidence>>;
    current.sleep = { selectedIds: [], score: null, eligibility: "provisional", comparable: false, maintenanceEligible: false, reasons: ["sleep_minimum_ten_complete_days"] };
    const result = scoreParticipant({ config, baseline, current });
    expect(result).toMatchObject({ status: "provisional", healthScore: null, improvementScore: null, overallScore: null });
    expect(result.reasons).toContain("sleep:sleep_minimum_ten_complete_days");
  });

  it("uses maintenance only when evidence says the approved healthy-band rule is satisfied", () => {
    const baseline = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("100", [`b-${marker}`], true)])) as never;
    const current = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("100", [`c-${marker}`], true)])) as never;
    const result = scoreParticipant({ config, baseline, current });
    expect(result.improvementScore).toBe("25");
  });
});
