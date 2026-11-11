import { describe, expect, it } from "vitest";

import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";

describe("manual measurement normalization", () => {
  it.each([
    [
      { marker: "vo2_max", value: "41.2", unit: "ml/kg/min" },
      { marker: "vo2_max", normalizedPayload: { value: "41.2" }, normalizedUnit: "ml/kg/min", flags: [] },
    ],
    [
      { marker: "waist_circumference", value: "35.5", unit: "in" },
      { marker: "waist_circumference", normalizedPayload: { value: "90.17" }, normalizedUnit: "cm", flags: [] },
    ],
    [
      { marker: "hba1c", value: "42", unit: "mmol/mol" },
      { marker: "hba1c", normalizedPayload: { value: "5.99416" }, normalizedUnit: "%", flags: [] },
    ],
    [
      { marker: "blood_pressure", systolic: "121", diastolic: "79", unit: "mmHg" },
      { marker: "blood_pressure", normalizedPayload: { systolic: "121", diastolic: "79" }, normalizedUnit: "mmHg", flags: [] },
    ],
    [
      { marker: "body_fat", value: "24.5", unit: "%" },
      { marker: "body_fat", normalizedPayload: { value: "24.5" }, normalizedUnit: "%", flags: [] },
    ],
    [
      { marker: "sleep", duration: "450", unit: "minutes" },
      { marker: "sleep", normalizedPayload: { durationHours: "7.5" }, normalizedUnit: "hours", flags: [] },
    ],
  ] as const)("normalizes %# without losing marker meaning", (input, expected) => {
    expect(normalizeManualMeasurement(input)).toEqual(expected);
  });

  it("flags plausible-review exceptions without discarding the original value", () => {
    expect(normalizeManualMeasurement({ marker: "blood_pressure", systolic: "320", diastolic: "210", unit: "mmHg" }))
      .toEqual({
        marker: "blood_pressure",
        normalizedPayload: { systolic: "320", diastolic: "210" },
        normalizedUnit: "mmHg",
        flags: ["systolic_outside_plausible_range", "diastolic_outside_plausible_range"],
      });
  });

  it.each([
    { marker: "vo2_max", value: "0", unit: "ml/kg/min" },
    { marker: "waist_circumference", value: "-1", unit: "cm" },
    { marker: "blood_pressure", systolic: "70", diastolic: "90", unit: "mmHg" },
    { marker: "sleep", duration: "1441", unit: "minutes" },
  ] as const)("rejects impossible input %#", (input) => {
    expect(() => normalizeManualMeasurement(input)).toThrow(RangeError);
  });
});
