import { describe, expect, it } from "vitest";
import { type ScoringConfig, validateConfig, withoutBodyFat } from "@/domain/policies/config";

const draft: ScoringConfig = {
  version: "draft-v1", state: "draft", activation: "simulation_only", approvalsComplete: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"],
  healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
};

describe("ADM-02 configuration validation", () => {
  it("accepts a draft simulation config while preserving draft state", () => expect(validateConfig(draft)).toEqual(draft));
  it("rejects weights or overall shares that do not total 100", () => {
    expect(() => validateConfig({ ...draft, weights: { ...draft.weights, sleep: "9" } })).toThrow(/weights/);
    expect(() => validateConfig({ ...draft, healthShare: "60" })).toThrow(/shares/);
  });
  it("rejects an active marker without a positive weight, naming the marker", () => {
    const zeroSleep = { ...draft, weights: { ...draft.weights, vo2: "35", sleep: "0" } };
    expect(() => validateConfig(zeroSleep)).toThrow(/active marker sleep must have a positive weight/);
    expect(() => validateConfig({ ...draft, weights: { ...draft.weights, vo2: "45", sleep: "-10" } })).toThrow(/active marker sleep must have a positive weight/);
    expect(validateConfig({ ...zeroSleep, activeMarkers: draft.activeMarkers.filter((marker) => marker !== "sleep") })).toMatchObject({ weights: { sleep: "0" } });
  });
  it("accepts a coverage rule only within the active markers", () => {
    expect(validateConfig({ ...draft, minimumMarkers: 5, requiredMarkers: ["vo2"] })).toMatchObject({ minimumMarkers: 5 });
    expect(() => validateConfig({ ...draft, minimumMarkers: 7 })).toThrow(/minimum markers/);
    expect(() => validateConfig({ ...draft, minimumMarkers: 0 })).toThrow(/minimum markers/);
    expect(() => validateConfig({ ...withoutBodyFat(draft), requiredMarkers: ["body_fat"] })).toThrow(/required markers/);
  });
  it("blocks official activation until approvals are recorded", () => {
    expect(() => validateConfig({ ...draft, state: "frozen", activation: "official" })).toThrow(/approval/);
  });
});

describe("SCR-11 group-wide body-fat exclusion", () => {
  it("renormalizes the five remaining weights once using high precision", () => {
    const five = withoutBodyFat(draft);
    expect(five.activeMarkers).not.toContain("body_fat");
    expect(five.weights).toEqual({
      vo2: "29.411764705882", waist_height: "23.529411764706", hba1c: "17.647058823529",
      resting_heart_rate: "17.647058823529", body_fat: "0", sleep: "11.764705882354",
    });
    expect(validateConfig(five)).toEqual(five);
  });
});
