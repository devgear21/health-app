import { describe, expect, it } from "vitest";
import { evaluateMaintenance } from "@/domain/policies/maintenance";

const band = { minimum: "70", maximum: "100", minimumInclusive: true, maximumInclusive: true };

describe("SCR-09 healthy-band maintenance", () => {
  it("requires eligible, comparable evidence at both endpoints inside the configured band", () => {
    expect(evaluateMaintenance({ baselineValue: "80", currentValue: "85", baselineEligible: true, currentEligible: true, comparable: true }, band)).toEqual({ eligible: true, reason: "healthy_band_maintained" });
    expect(evaluateMaintenance({ baselineValue: "95", currentValue: "65", baselineEligible: true, currentEligible: true, comparable: true }, band)).toEqual({ eligible: false, reason: "current_outside_healthy_band" });
    expect(evaluateMaintenance({ baselineValue: "65", currentValue: "85", baselineEligible: true, currentEligible: true, comparable: true }, band)).toEqual({ eligible: false, reason: "baseline_outside_healthy_band" });
  });

  it("never infers maintenance from a high score when evidence is ineligible or incomparable", () => {
    expect(evaluateMaintenance({ baselineValue: "100", currentValue: "100", baselineEligible: false, currentEligible: true, comparable: true }, band)).toEqual({ eligible: false, reason: "baseline_ineligible" });
    expect(evaluateMaintenance({ baselineValue: "100", currentValue: "100", baselineEligible: true, currentEligible: false, comparable: true }, band)).toEqual({ eligible: false, reason: "current_ineligible" });
    expect(evaluateMaintenance({ baselineValue: "100", currentValue: "100", baselineEligible: true, currentEligible: true, comparable: false }, band)).toEqual({ eligible: false, reason: "not_comparable" });
  });

  it("honors open and one-sided configured bounds", () => {
    expect(evaluateMaintenance({ baselineValue: "70", currentValue: "70", baselineEligible: true, currentEligible: true, comparable: true }, { minimum: "70", minimumInclusive: false })).toEqual({ eligible: false, reason: "baseline_outside_healthy_band" });
    expect(evaluateMaintenance({ baselineValue: "5", currentValue: "4", baselineEligible: true, currentEligible: true, comparable: true }, { maximum: "6", maximumInclusive: true })).toEqual({ eligible: true, reason: "healthy_band_maintained" });
  });
});
