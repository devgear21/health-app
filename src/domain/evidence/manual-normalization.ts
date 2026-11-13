import { canonical, Decimal } from "@/domain/scoring/decimal";
import { convertHba1cMmolMolToPercent, vo2FromFriendTreadmill } from "@/domain/scoring/markers";

export type ManualMeasurementInput =
  | { marker: "vo2_max"; value?: string; treadmill?: { speed: string; speedUnit: "km/h" | "mph"; gradePercent: string }; unit: "ml/kg/min" }
  | { marker: "waist_circumference"; value: string; unit: "cm" | "in" }
  | { marker: "hba1c"; value: string; unit: "%" | "mmol/mol" }
  | { marker: "blood_pressure"; systolic: string; diastolic: string; unit: "mmHg" }
  | { marker: "body_fat"; value: string; unit: "%" }
  | { marker: "body_weight"; value: string; unit: "kg" | "lb" }
  | { marker: "sleep"; duration: string; unit: "minutes" | "hours" };

export type NormalizedManualMeasurement = {
  marker: ManualMeasurementInput["marker"];
  normalizedPayload: Record<string, string>;
  normalizedUnit: string;
  flags: string[];
};

function positive(value: string, field: string): Decimal {
  const parsed = new Decimal(value);
  if (!parsed.isFinite() || parsed.lte(0)) throw new RangeError(`${field} must be positive`);
  return parsed;
}

function outside(value: Decimal, minimum: Decimal.Value, maximum: Decimal.Value): boolean {
  return value.lt(minimum) || value.gt(maximum);
}

export function normalizeManualMeasurement(input: ManualMeasurementInput): NormalizedManualMeasurement {
  if (input.marker === "vo2_max") {
    if ((input.value === undefined) === (input.treadmill === undefined)) throw new RangeError("VO2 max needs either a value or treadmill inputs");
    const value = input.treadmill
      ? new Decimal(vo2FromFriendTreadmill(input.treadmill.speed, input.treadmill.speedUnit, input.treadmill.gradePercent))
      : positive(input.value!, "VO2 max");
    return {
      marker: input.marker,
      normalizedPayload: { value: canonical(value) },
      normalizedUnit: "ml/kg/min",
      flags: outside(value, 5, 100) ? ["value_outside_plausible_range"] : [],
    };
  }
  if (input.marker === "waist_circumference") {
    const source = positive(input.value, "Waist circumference");
    const value = input.unit === "in" ? source.times("2.54") : source;
    return {
      marker: input.marker,
      normalizedPayload: { value: canonical(value) },
      normalizedUnit: "cm",
      flags: outside(value, 40, 250) ? ["value_outside_plausible_range"] : [],
    };
  }
  if (input.marker === "hba1c") {
    positive(input.value, "HbA1c");
    const value = new Decimal(input.unit === "mmol/mol" ? convertHba1cMmolMolToPercent(input.value) : input.value);
    return {
      marker: input.marker,
      normalizedPayload: { value: canonical(value) },
      normalizedUnit: "%",
      flags: outside(value, 2, 20) ? ["value_outside_plausible_range"] : [],
    };
  }
  if (input.marker === "blood_pressure") {
    const systolic = positive(input.systolic, "Systolic pressure");
    const diastolic = positive(input.diastolic, "Diastolic pressure");
    if (systolic.lte(diastolic)) throw new RangeError("Systolic pressure must be greater than diastolic pressure");
    const flags: string[] = [];
    if (outside(systolic, 50, 300)) flags.push("systolic_outside_plausible_range");
    if (outside(diastolic, 30, 200)) flags.push("diastolic_outside_plausible_range");
    return {
      marker: input.marker,
      normalizedPayload: { systolic: canonical(systolic), diastolic: canonical(diastolic) },
      normalizedUnit: "mmHg",
      flags,
    };
  }
  if (input.marker === "body_fat") {
    const value = positive(input.value, "Body fat");
    return {
      marker: input.marker,
      normalizedPayload: { value: canonical(value) },
      normalizedUnit: "%",
      flags: outside(value, 1, 75) ? ["value_outside_plausible_range"] : [],
    };
  }
  if (input.marker === "body_weight") {
    const source = positive(input.value, "Body weight");
    const value = input.unit === "lb" ? source.times("0.45359237") : source;
    return {
      marker: input.marker,
      normalizedPayload: { value: canonical(value) },
      normalizedUnit: "kg",
      flags: outside(value, 25, 350) ? ["value_outside_plausible_range"] : [],
    };
  }
  const source = positive(input.duration, "Sleep duration");
  const durationHours = input.unit === "minutes" ? source.div(60) : source;
  if (durationHours.gt(24)) throw new RangeError("Sleep duration cannot exceed 24 hours");
  return {
    marker: input.marker,
    normalizedPayload: { durationHours: canonical(durationHours) },
    normalizedUnit: "hours",
    flags: outside(durationHours, 1, 16) ? ["duration_outside_plausible_range"] : [],
  };
}
