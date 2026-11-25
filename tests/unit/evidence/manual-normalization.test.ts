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
      { marker: "resting_heart_rate", value: "72", unit: "bpm" },
      { marker: "resting_heart_rate", normalizedPayload: { value: "72" }, normalizedUnit: "bpm", flags: [] },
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

  it.each([["34", ["value_outside_plausible_range"]], ["35", []], ["120", []], ["121", ["value_outside_plausible_range"]]] as const)("flags a %s bpm resting heart rate for review without discarding it", (value, flags) => {
    expect(normalizeManualMeasurement({ marker: "resting_heart_rate", value, unit: "bpm" }))
      .toEqual({ marker: "resting_heart_rate", normalizedPayload: { value }, normalizedUnit: "bpm", flags });
  });

  it.each([
    { marker: "vo2_max", value: "0", unit: "ml/kg/min" },
    { marker: "waist_circumference", value: "-1", unit: "cm" },
    { marker: "resting_heart_rate", value: "0", unit: "bpm" },
    { marker: "sleep", duration: "1441", unit: "minutes" },
  ] as const)("rejects impossible input %#", (input) => {
    expect(() => normalizeManualMeasurement(input)).toThrow(RangeError);
  });
});
