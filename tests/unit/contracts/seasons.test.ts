import { describe, expect, it } from "vitest";

import { scoringRulesInput } from "@/contracts/seasons";

const rules = {
  activation: "simulation_only" as const,
  activationAllowed: false,
  weights: { vo2: "100", waist_height: "0", hba1c: "0", resting_heart_rate: "0", body_fat: "0", sleep: "0" },
  activeMarkers: ["vo2"] as const,
  healthShare: "70",
  improvementShare: "30",
  progressMode: "protected" as const,
  progressGap: "20",
  maintenanceCredit: "25",
  referenceVersion: "synthetic-ref-v1",
  lateEntryRule: "unranked" as const,
  evidencePolicy: { sleepMode: "duration-only" as const, waistMaximumDifferenceCm: "1", bodyFatMinimumCount: 3, hba1cTimingToleranceDays: 2 },
  healthyBands: { vo2: { minimum: "80" } },
};

describe("season scoring rules", () => {
  it("retains all deterministic evidence-policy inputs", () => {
    expect(scoringRulesInput.parse(rules)).toMatchObject({
      evidencePolicy: { sleepMode: "duration-only", waistMaximumDifferenceCm: "1", bodyFatMinimumCount: 3, hba1cTimingToleranceDays: 2 },
      healthyBands: { vo2: { minimum: "80", minimumInclusive: true, maximumInclusive: true } },
    });
  });

  it("switches the weekly streak badge on by default, also for badge policies saved before it existed", () => {
    expect(scoringRulesInput.parse(rules).badgePolicy.weeklyStreak).toBe(true);
    const saved = { version: "badge-v1", verifiedCompletion: true, healthyMaintenance: true, personalBest: true, markerAchievementThreshold: "90" };
    expect(scoringRulesInput.parse({ ...rules, badgePolicy: saved }).badgePolicy.weeklyStreak).toBe(true);
    expect(scoringRulesInput.parse({ ...rules, badgePolicy: { ...saved, weeklyStreak: false } }).badgePolicy.weeklyStreak).toBe(false);
  });

  it("requires a healthy band for every active marker", () => {
    expect(() => scoringRulesInput.parse({ ...rules, activeMarkers: ["vo2", "sleep"] })).toThrow(/healthy band required/);
  });

  it("rejects invalid aggregation policy values and inverted bands", () => {
    expect(() => scoringRulesInput.parse({ ...rules, evidencePolicy: { ...rules.evidencePolicy, bodyFatMinimumCount: 0 } })).toThrow();
    expect(() => scoringRulesInput.parse({ ...rules, healthyBands: { vo2: { minimum: "90", maximum: "80" } } })).toThrow(/minimum cannot exceed maximum/);
  });

  it("keeps coverage rules optional and checks them against the active markers", () => {
    expect(scoringRulesInput.parse(rules).minimumMarkers).toBeUndefined();
    expect(scoringRulesInput.parse({ ...rules, minimumMarkers: 1, requiredMarkers: ["vo2"] })).toMatchObject({ minimumMarkers: 1, requiredMarkers: ["vo2"] });
    expect(() => scoringRulesInput.parse({ ...rules, minimumMarkers: 2 })).toThrow(/cannot exceed active markers/);
    expect(() => scoringRulesInput.parse({ ...rules, requiredMarkers: ["sleep"] })).toThrow(/required markers must be active/);
  });
});
