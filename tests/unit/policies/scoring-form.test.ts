import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { MarkerKey } from "@/domain/policies/config";
import { checkScoringForm, evidenceRows, formValuesFromRules, rulesFromForm, type EvidenceRow, type ScoringFormValues } from "@/domain/policies/scoring-form";
import { Decimal } from "@/domain/scoring/decimal";

const base = {
  activation: "simulation_only", weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"], minimumMarkers: 5, requiredMarkers: ["vo2"],
  healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
  referenceVersion: "brief-v1", healthyBands: { vo2: { minimum: "80" } },
};

const defaultEvidenceFields = {
  vo2_single_test: { windowDays: "90", minimumReadings: "1" }, vo2_wearable: { windowDays: "14", minimumReadings: "3" },
  waist_height: { windowDays: "14", minimumReadings: "2" }, hba1c: { windowDays: "90", minimumReadings: "1" },
  resting_heart_rate: { windowDays: "14", minimumReadings: "3" }, body_fat: { windowDays: "14", minimumReadings: "3" },
  sleep: { windowDays: "14", minimumReadings: "10" },
};

describe("scoring settings form", () => {
  const values = formValuesFromRules(base);

  it("pre-fills from a configuration's rules", () => {
    expect(values).toEqual({
      weights: base.weights, healthShare: "70", maintenanceCredit: "25", progressMode: "protected", progressGap: "20",
      minimumMarkers: "5", requiredMarkers: ["vo2"],
      evidence: defaultEvidenceFields, waistMaximumSpreadCm: "1",
    });
  });

  it("pre-fills a configuration's own evidence rules", () => {
    const evidenceRules = {
      vo2: { singleTest: { windowDays: 60, minimumReadings: 1 }, wearable: { windowDays: 21, minimumReadings: 4 } },
      waist_height: { windowDays: 28, minimumReadings: 3, maximumSpreadCm: "1.5" },
      hba1c: { windowDays: 120, minimumReadings: 1 }, resting_heart_rate: { windowDays: 14, minimumReadings: 5 },
      body_fat: { windowDays: 14, minimumReadings: 2 }, sleep: { windowDays: 21, minimumReadings: 14 },
    };
    expect(formValuesFromRules({ ...base, evidenceRules })).toMatchObject({
      evidence: {
        vo2_single_test: { windowDays: "60", minimumReadings: "1" }, vo2_wearable: { windowDays: "21", minimumReadings: "4" },
        waist_height: { windowDays: "28", minimumReadings: "3" }, hba1c: { windowDays: "120", minimumReadings: "1" },
        resting_heart_rate: { windowDays: "14", minimumReadings: "5" }, body_fat: { windowDays: "14", minimumReadings: "2" },
        sleep: { windowDays: "21", minimumReadings: "14" },
      },
      waistMaximumSpreadCm: "1.5",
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

  it("explains what is wrong with the evidence rules", () => {
    const broken: ScoringFormValues = {
      ...values, waistMaximumSpreadCm: "0",
      evidence: { ...values.evidence, hba1c: { windowDays: "200", minimumReadings: "1" }, body_fat: { windowDays: "14", minimumReadings: "0" }, sleep: { windowDays: "14", minimumReadings: "15" } },
    };
    expect(checkScoringForm(broken)).toEqual([
      "HbA1c scoring window must be a whole number of days from 7 to 180.",
      "Body fat minimum readings must be a whole number of at least 1.",
      "Sleep (nights) minimum readings cannot be more than its 14-day window.",
      "Waist maximum spread must be more than 0 cm.",
    ]);
  });

  it("turns the form into rules, keeping every other setting from the base", () => {
    const rules = rulesFromForm({ ...values, weights: { ...values.weights, body_fat: "0", vo2: "40" }, healthShare: "60", minimumMarkers: "4" }, base);
    expect(rules).toMatchObject({
      weights: { vo2: "40", body_fat: "0" }, activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "sleep"],
      healthShare: "60", improvementShare: "40", minimumMarkers: 4, requiredMarkers: ["vo2"],
      referenceVersion: "brief-v1", healthyBands: base.healthyBands,
    });
  });

  it("writes the evidence rules into the configuration", () => {
    const rules = rulesFromForm({
      ...values, waistMaximumSpreadCm: "1.50",
      evidence: { ...values.evidence, vo2_wearable: { windowDays: "21", minimumReadings: "4" }, hba1c: { windowDays: " 120 ", minimumReadings: "1" } },
    }, base);
    expect(rules.evidenceRules).toEqual({
      vo2: { singleTest: { windowDays: 90, minimumReadings: 1 }, wearable: { windowDays: 21, minimumReadings: 4 } },
      waist_height: { windowDays: 14, minimumReadings: 2, maximumSpreadCm: "1.5" },
      hba1c: { windowDays: 120, minimumReadings: 1 },
      resting_heart_rate: { windowDays: 14, minimumReadings: 3 },
      body_fat: { windowDays: 14, minimumReadings: 3 },
      sleep: { windowDays: 14, minimumReadings: 10 },
    });
  });

  it("saves weights and shares with surrounding whitespace as the trimmed value", () => {
    const edited: ScoringFormValues = {
      ...values, weights: { ...values.weights, vo2: "25 ", sleep: "\t10" }, healthShare: " 70",
      maintenanceCredit: " 25 ", progressGap: "20\n", minimumMarkers: " 5 ", waistMaximumSpreadCm: " 1.5 ",
    };
    expect(checkScoringForm(edited)).toEqual([]);
    expect(rulesFromForm(edited, base)).toMatchObject({
      weights: { vo2: "25", sleep: "10" }, healthShare: "70", improvementShare: "30", maintenanceCredit: "25", progressGap: "20", minimumMarkers: 5,
      evidenceRules: { waist_height: { maximumSpreadCm: "1.5" } },
    });
  });

  it("saves anything the checks accept without throwing", () => {
    const space = fc.constantFrom("", " ", "  ", "\t", "\n", " ", " \t ");
    const padded = (value: fc.Arbitrary<string>) => fc.tuple(space, value, space).map(([before, inner, after]) => before + inner + after);
    /** A padded value, usually one of the candidates and sometimes a short random string. */
    const mostlyCandidate = (...candidates: string[]) => padded(fc.oneof({ arbitrary: fc.constantFrom(...candidates), weight: 19 }, { arbitrary: fc.string({ maxLength: 4 }), weight: 1 }));
    const markers = Object.keys(values.weights) as MarkerKey[];
    // Six weights that add up to 100, in tenths: the gaps between five sorted cut points in 0-1000.
    const weights = fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: markers.length - 1, maxLength: markers.length - 1 })
      .map((cuts) => [0, ...cuts.sort((a, b) => a - b), 1000])
      .chain((points) => fc.tuple(...markers.map((_, index) => padded(fc.constant(new Decimal(points[index + 1] - points[index]).div(10).toString())))))
      .map((typed) => Object.fromEntries(markers.map((marker, index) => [marker, typed[index]])) as ScoringFormValues["weights"]);
    const evidenceRow = fc.record({ windowDays: mostlyCandidate("14", "90", "7", "180"), minimumReadings: mostlyCandidate("1", "3", "10") });
    const form = fc.record({
      weights,
      healthShare: mostlyCandidate("0", "70", "100", "70.5"),
      maintenanceCredit: mostlyCandidate("0", "25", "100", "12.5"),
      progressMode: fc.constantFrom("protected", "capped", "original"),
      progressGap: mostlyCandidate("20", "0.5"),
      minimumMarkers: mostlyCandidate("1", "2"),
      requiredMarkers: fc.subarray(markers, { maxLength: 2 }),
      evidence: fc.record(Object.fromEntries(evidenceRows.map((row) => [row, evidenceRow])) as Record<EvidenceRow, typeof evidenceRow>),
      waistMaximumSpreadCm: mostlyCandidate("1", "1.5"),
    });
    let saved = 0;
    fc.assert(fc.property(form, (candidate: ScoringFormValues) => {
      if (checkScoringForm(candidate).length > 0) return;
      saved += 1;
      expect(() => rulesFromForm(candidate, base)).not.toThrow();
    }), { numRuns: 1000 });
    expect(saved).toBeGreaterThan(50);
  });
});
