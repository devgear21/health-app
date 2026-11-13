import { describe, expect, it } from "vitest";

import { aggregateVo2 } from "@/domain/evidence/aggregation";
import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";
import { acceptedMethods, sleepHoursBetween } from "@/domain/evidence/methods";
import { vo2FromFriendTreadmill } from "@/domain/scoring/markers";

describe("FRIEND treadmill VO₂ max", () => {
  it("uses speed in m/min and grade as a fraction: speed × (0.17 + grade × 0.79) + 3.5", () => {
    expect(vo2FromFriendTreadmill("12", "km/h", "0")).toBe("37.5");
    expect(vo2FromFriendTreadmill("6", "mph", "5")).toBe("37.2157568");
  });

  it("rejects non-positive speed and negative grade", () => {
    expect(() => vo2FromFriendTreadmill("0", "km/h", "0")).toThrow(RangeError);
    expect(() => vo2FromFriendTreadmill("10", "km/h", "-1")).toThrow(RangeError);
  });

  it("normalizes a treadmill entry into a VO₂ max value and keeps the inputs as the original", () => {
    expect(normalizeManualMeasurement({ marker: "vo2_max", unit: "ml/kg/min", treadmill: { speed: "12", speedUnit: "km/h", gradePercent: "0" } }))
      .toEqual({ marker: "vo2_max", normalizedPayload: { value: "37.5" }, normalizedUnit: "ml/kg/min", flags: [] });
  });

  it("needs exactly one of a value or treadmill inputs", () => {
    expect(() => normalizeManualMeasurement({ marker: "vo2_max", unit: "ml/kg/min" })).toThrow(RangeError);
    expect(() => normalizeManualMeasurement({ marker: "vo2_max", unit: "ml/kg/min", value: "40", treadmill: { speed: "12", speedUnit: "km/h", gradePercent: "0" } })).toThrow(RangeError);
  });
});

describe("VO₂ max readings needed", () => {
  const reading = (id: string, method: string, value = "40") => ({ id, capturedAt: `2026-01-0${id.length}T08:00:00Z`, value, method });

  it("accepts a single laboratory or treadmill test", () => {
    expect(aggregateVo2([reading("a", "Laboratory test", "44")])).toEqual({ status: "eligible", value: "44", selectedIds: ["a"] });
    expect(aggregateVo2([reading("a", "Treadmill test (FRIEND)", "38")])).toEqual({ status: "eligible", value: "38", selectedIds: ["a"] });
  });

  it("prefers a test over wearable estimates in the same window", () => {
    expect(aggregateVo2([reading("a", "Wearable estimate", "50"), reading("bb", "Laboratory test", "42"), reading("ccc", "Wearable estimate", "51")]))
      .toEqual({ status: "eligible", value: "42", selectedIds: ["bb"] });
  });

  it("still needs three wearable estimates", () => {
    expect(aggregateVo2([reading("a", "Wearable estimate")])).toEqual({ status: "provisional", value: null, reasons: ["vo2_minimum_three_readings"] });
  });
});

describe("accepted methods", () => {
  it("lists the brief's sources for VO₂ max and body fat", () => {
    expect(acceptedMethods.vo2_max).toEqual(["Laboratory test", "Treadmill test (FRIEND)", "Wearable estimate"]);
    expect(acceptedMethods.body_fat).toEqual(["DEXA", "BIA / smart scale", "Skinfold calipers", "Other approved method"]);
  });
});

describe("sleep duration from bedtime and wake time", () => {
  it("wraps past midnight", () => {
    expect(sleepHoursBetween(23 * 60 + 30, 7 * 60)).toBe("7.5");
    expect(sleepHoursBetween(60, 8 * 60 + 15)).toBe("7.25");
  });

  it("rejects equal times", () => {
    expect(() => sleepHoursBetween(420, 420)).toThrow(RangeError);
  });
});

describe("body weight", () => {
  it("is stored in kilograms, converting from pounds, and keeps the original", () => {
    expect(normalizeManualMeasurement({ marker: "body_weight", value: "72.4", unit: "kg" }))
      .toEqual({ marker: "body_weight", normalizedPayload: { value: "72.4" }, normalizedUnit: "kg", flags: [] });
    expect(normalizeManualMeasurement({ marker: "body_weight", value: "160", unit: "lb" }).normalizedPayload).toEqual({ value: "72.5747792" });
  });

  it("flags implausible values without rejecting them", () => {
    expect(normalizeManualMeasurement({ marker: "body_weight", value: "900", unit: "kg" }).flags).toEqual(["value_outside_plausible_range"]);
  });
});
