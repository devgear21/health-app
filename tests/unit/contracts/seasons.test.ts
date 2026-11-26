import { describe, expect, it } from "vitest";

import { createSeasonInput, newScoringRulesInput, scoringRulesInput, seasonWindowsValid } from "@/contracts/seasons";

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

  it("rejects a new config with an active marker whose weight is zero, but still reads one already stored", () => {
    const twoMarkers = { ...rules, activeMarkers: ["vo2", "sleep"], healthyBands: { ...rules.healthyBands, sleep: { minimum: "7" } } };
    expect(() => newScoringRulesInput.parse(twoMarkers)).toThrow(/active marker sleep must have a positive weight/);
    expect(newScoringRulesInput.parse({ ...twoMarkers, weights: { ...rules.weights, vo2: "60", sleep: "40" } }).activeMarkers).toEqual(["vo2", "sleep"]);
    expect(scoringRulesInput.parse(twoMarkers).activeMarkers).toEqual(["vo2", "sleep"]);
  });

  it("keeps coverage rules optional and checks them against the active markers", () => {
    expect(scoringRulesInput.parse(rules).minimumMarkers).toBeUndefined();
    expect(scoringRulesInput.parse({ ...rules, minimumMarkers: 1, requiredMarkers: ["vo2"] })).toMatchObject({ minimumMarkers: 1, requiredMarkers: ["vo2"] });
    expect(() => scoringRulesInput.parse({ ...rules, minimumMarkers: 2 })).toThrow(/cannot exceed active markers/);
    expect(() => scoringRulesInput.parse({ ...rules, requiredMarkers: ["sleep"] })).toThrow(/required markers must be active/);
  });

  it("reads a configuration without evidence rules with the default rules", () => {
    expect(scoringRulesInput.parse(rules).evidenceRules).toEqual({
      vo2: { singleTest: { windowDays: 90, minimumReadings: 1 }, wearable: { windowDays: 14, minimumReadings: 3 } },
      waist_height: { windowDays: 14, minimumReadings: 2, maximumSpreadCm: "1" },
      hba1c: { windowDays: 90, minimumReadings: 1 },
      resting_heart_rate: { windowDays: 14, minimumReadings: 3 },
      body_fat: { windowDays: 14, minimumReadings: 3 },
      sleep: { windowDays: 14, minimumReadings: 10 },
    });
  });

  it("checks evidence rules: windows of 7 to 180 days, at least one reading, sleep readings within the sleep window", () => {
    const defaults = scoringRulesInput.parse(rules).evidenceRules;
    const withRules = (evidenceRules: unknown) => scoringRulesInput.parse({ ...rules, evidenceRules });
    expect(withRules({ ...defaults, hba1c: { windowDays: 180, minimumReadings: 1 } }).evidenceRules.hba1c).toEqual({ windowDays: 180, minimumReadings: 1 });
    expect(() => withRules({ ...defaults, hba1c: { windowDays: 181, minimumReadings: 1 } })).toThrow(/7-180 days/);
    expect(() => withRules({ ...defaults, vo2: { ...defaults.vo2, wearable: { windowDays: 6, minimumReadings: 3 } } })).toThrow(/7-180 days/);
    expect(() => withRules({ ...defaults, body_fat: { windowDays: 14, minimumReadings: 0 } })).toThrow(/at least 1/);
    expect(() => withRules({ ...defaults, sleep: { windowDays: 14, minimumReadings: 15 } })).toThrow(/cannot exceed the sleep window/);
    expect(() => withRules({ ...defaults, waist_height: { ...defaults.waist_height, maximumSpreadCm: "0" } })).toThrow(/waist spread/);
  });

  it("needs only the sleep mode in the evidence policy once evidence rules hold the rest", () => {
    expect(scoringRulesInput.parse({ ...rules, evidencePolicy: { sleepMode: "combined" } }).evidencePolicy).toEqual({ sleepMode: "combined" });
  });
});

describe("season windows", () => {
  const season = { startsOn: "2027-01-01", endsOn: "2027-03-31", baselineStartsOn: "2027-01-01", baselineEndsOn: "2027-01-14" };

  it("creates a season from its dates and baseline window alone, with no endpoint window", () => {
    const parsed = createSeasonInput.parse({ ...season, groupId: crypto.randomUUID(), configId: crypto.randomUUID(), name: "Spring", correlationId: crypto.randomUUID(), endpointStartsOn: "2027-03-18", endpointEndsOn: "2027-03-31" });
    expect(parsed).not.toHaveProperty("endpointStartsOn");
    expect(parsed).not.toHaveProperty("endpointEndsOn");
    expect(seasonWindowsValid(season)).toBe(true);
  });

  it("keeps the baseline window inside the season, closing before the season's last day", () => {
    expect(seasonWindowsValid({ ...season, baselineStartsOn: "2026-12-31" })).toBe(false);
    expect(seasonWindowsValid({ ...season, baselineStartsOn: "2027-01-15" })).toBe(false);
    expect(seasonWindowsValid({ ...season, baselineEndsOn: "2027-03-31" })).toBe(false);
    expect(seasonWindowsValid({ ...season, baselineEndsOn: "2027-03-30" })).toBe(true);
    expect(seasonWindowsValid({ ...season, baselineStartsOn: "2027-01-14" })).toBe(true);
    expect(seasonWindowsValid({ ...season, endsOn: "2027-01-01", baselineEndsOn: "2027-01-01" })).toBe(false);
  });
});
