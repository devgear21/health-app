import { describe, expect, it } from "vitest";
import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { scoreParticipant, type MarkerEvidence } from "@/domain/scoring/engine";

const config: ScoringConfig = {
  version: "draft-v1", state: "draft", activation: "simulation_only", approvalsComplete: false,
  weights: { vo2: "29.411764705882", waist_height: "23.529411764706", hba1c: "17.647058823529", resting_heart_rate: "17.647058823529", body_fat: "0", sleep: "11.764705882354" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "sleep"],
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

  describe("5-of-6 coverage", () => {
    const six: ScoringConfig = {
      ...config,
      weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
      activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"],
      minimumMarkers: 5, requiredMarkers: ["vo2"],
    };
    const missing: MarkerEvidence = { selectedIds: [], score: null, eligibility: "provisional", comparable: false, maintenanceEligible: false, reasons: ["evidence_missing"] };
    const windows = (score: (marker: MarkerKey) => string) => ({
      baseline: Object.fromEntries(six.activeMarkers.map((marker) => [marker, evidence("50", [`b-${marker}`])])) as Partial<Record<MarkerKey, MarkerEvidence>>,
      current: Object.fromEntries(six.activeMarkers.map((marker) => [marker, evidence(score(marker), [`c-${marker}`])])) as Partial<Record<MarkerKey, MarkerEvidence>>,
    });

    it("ranks six covered markers exactly as before", () => {
      const { baseline, current } = windows(() => "60");
      const result = scoreParticipant({ config: six, baseline, current });
      expect(result).toMatchObject({ status: "eligible", healthScore: "60", improvementScore: "20", overallScore: "48", coveredMarkers: six.activeMarkers, missingMarkers: [] });
    });

    it("ranks five markers with the missing weight shared, still out of 100", () => {
      const { baseline, current } = windows((marker) => (marker === "vo2" ? "100" : "60"));
      delete current.hba1c;
      const result = scoreParticipant({ config: six, baseline, current });
      expect(result.status).toBe("eligible");
      expect(result.missingMarkers).toEqual(["hba1c"]);
      expect(result.markers.hba1c).toBeUndefined();
      // vo2 carries 25/85 of the score: 100 × 25/85 + 60 × 60/85 = 71.7647…
      expect(Number(result.healthScore)).toBeCloseTo(71.7647058824, 8);
      const weights = Object.values(result.markers).map((marker) => Number(marker!.weight));
      expect(weights.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(100, 10);
      expect(result.markers.vo2).toMatchObject({ configuredWeight: "25" });
      expect(result.reasons).toContain("hba1c:current_missing");
    });

    it("does not rank without a required marker", () => {
      const { baseline, current } = windows(() => "60");
      current.vo2 = missing;
      const result = scoreParticipant({ config: six, baseline, current });
      expect(result).toMatchObject({ status: "provisional", healthScore: null, overallScore: null });
      expect(result.reasons).toContain("coverage:required_marker_missing:vo2");
    });

    it("does not rank with only four markers", () => {
      const { baseline, current } = windows(() => "60");
      delete baseline.sleep;
      current.hba1c = missing;
      const result = scoreParticipant({ config: six, baseline, current });
      expect(result.status).toBe("provisional");
      expect(result.reasons).toContain("coverage:below_minimum:4_of_5");
    });

    it("never gives a negative improvement when a marker is missing", () => {
      const { baseline, current } = windows(() => "10");
      delete current.sleep;
      const result = scoreParticipant({ config: six, baseline, current });
      expect(Number(result.improvementScore)).toBeGreaterThanOrEqual(0);
    });

    it("requires full coverage when a configuration sets no coverage rule", () => {
      const { baseline, current } = windows(() => "60");
      delete current.hba1c;
      const result = scoreParticipant({ config: { ...six, minimumMarkers: undefined, requiredMarkers: undefined }, baseline, current });
      expect(result.status).toBe("provisional");
    });
  });

  it("uses maintenance only when evidence says the approved healthy-band rule is satisfied", () => {
    const baseline = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("100", [`b-${marker}`], true)])) as never;
    const current = Object.fromEntries(config.activeMarkers.map((marker) => [marker, evidence("100", [`c-${marker}`], true)])) as never;
    const result = scoreParticipant({ config, baseline, current });
    expect(result.improvementScore).toBe("25");
  });
});
