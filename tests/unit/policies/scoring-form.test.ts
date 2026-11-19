import { describe, expect, it } from "vitest";

import { checkScoringForm, formValuesFromRules, rulesFromForm, type ScoringFormValues } from "@/domain/policies/scoring-form";

const base = {
  activation: "simulation_only", weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"], minimumMarkers: 5, requiredMarkers: ["vo2"],
  healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
  referenceVersion: "brief-v1", healthyBands: { vo2: { minimum: "80" } },
};

describe("scoring settings form", () => {
  const values = formValuesFromRules(base);

  it("pre-fills from a configuration's rules", () => {
    expect(values).toEqual({
      weights: base.weights, healthShare: "70", maintenanceCredit: "25", progressMode: "protected", progressGap: "20",
      minimumMarkers: "5", requiredMarkers: ["vo2"],
    });
  });

  it("treats a configuration without a coverage rule as needing every active marker", () => {
    expect(formValuesFromRules({ ...base, minimumMarkers: undefined, requiredMarkers: undefined })).toMatchObject({ minimumMarkers: "6", requiredMarkers: base.activeMarkers });
  });

  it("accepts valid settings", () => expect(checkScoringForm(values)).toEqual([]));

  it("explains what is wrong", () => {
    const broken: ScoringFormValues = { ...values, weights: { ...values.weights, sleep: "5" }, healthShare: "120", minimumMarkers: "7", requiredMarkers: ["vo2", "sleep"] };
    expect(checkScoringForm(broken)).toEqual([
      "Marker weights add up to 95%; they must add up to 100%.",
      "Current health share must be between 0 and 100%.",
      "Markers needed to be ranked must be between 1 and 6.",
    ]);
    expect(checkScoringForm({ ...values, weights: { ...values.weights, sleep: "0", vo2: "35" }, requiredMarkers: ["sleep"], minimumMarkers: "5" })).toEqual(["Sleep is required but has no weight."]);
  });

  it("turns the form into rules, keeping every other setting from the base", () => {
    const rules = rulesFromForm({ ...values, weights: { ...values.weights, body_fat: "0", vo2: "40" }, healthShare: "60", minimumMarkers: "4" }, base);
    expect(rules).toMatchObject({
      weights: { vo2: "40", body_fat: "0" }, activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "sleep"],
      healthShare: "60", improvementShare: "40", minimumMarkers: 4, requiredMarkers: ["vo2"],
      referenceVersion: "brief-v1", healthyBands: base.healthyBands,
    });
  });
});
