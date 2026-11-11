import { describe, expect, it } from "vitest";
import { aggregateBodyFat, aggregateWaistDuplicates } from "@/domain/evidence/aggregation";

describe("waist duplicate evidence", () => {
  const readings = [
    { id: "w2", capturedAt: "2026-01-02T08:01:00Z", waistCm: "85", protocol: "midpoint", heightCm: "170", heightProfileVersion: "height-v1" },
    { id: "w1", capturedAt: "2026-01-02T08:00:00Z", waistCm: "84", protocol: "midpoint", heightCm: "170", heightProfileVersion: "height-v1" },
  ];
  it("uses the approved mean reducer and preserves fixed-height lineage", () => {
    expect(aggregateWaistDuplicates(readings, "2")).toEqual({ status: "eligible", value: "84.5", selectedIds: ["w1", "w2"] });
  });
  it("withholds protocol, height-version and duplicate-spread mismatches", () => {
    expect(aggregateWaistDuplicates([{ ...readings[0]!, protocol: "iliac" }, readings[1]!], "2")).toMatchObject({ status: "provisional", reasons: ["waist_protocol_mismatch"] });
    expect(aggregateWaistDuplicates([{ ...readings[0]!, heightProfileVersion: "height-v2" }, readings[1]!], "2")).toMatchObject({ status: "provisional", reasons: ["waist_height_lineage_mismatch"] });
    expect(aggregateWaistDuplicates([{ ...readings[0]!, waistCm: "90" }, readings[1]!], "2")).toMatchObject({ status: "provisional", reasons: ["waist_duplicate_spread_exceeded"] });
  });
});

describe("experimental body-fat evidence", () => {
  const readings = [
    { id: "b2", capturedAt: "2026-01-02T08:01:00Z", percent: "20", method: "bia", instrument: "scale-a", conditionKey: "morning-fasted" },
    { id: "b1", capturedAt: "2026-01-02T08:00:00Z", percent: "22", method: "bia", instrument: "scale-a", conditionKey: "morning-fasted" },
  ];
  it("averages the approved minimum set with deterministic ID order", () => {
    expect(aggregateBodyFat(readings, 2)).toEqual({ status: "eligible", value: "21", selectedIds: ["b1", "b2"] });
  });
  it("withholds method, instrument, condition and minimum-count mismatches", () => {
    expect(aggregateBodyFat(readings.slice(0, 1), 2)).toMatchObject({ status: "provisional", reasons: ["body_fat_minimum_count"] });
    expect(aggregateBodyFat([{ ...readings[0]!, instrument: "scale-b" }, readings[1]!], 2)).toMatchObject({ status: "provisional", reasons: ["body_fat_comparability_mismatch"] });
  });
});
