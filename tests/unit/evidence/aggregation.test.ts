import { describe, expect, it } from "vitest";
import { aggregateBloodPressure, aggregateSleepDays, aggregateVo2 } from "@/domain/evidence/aggregation";

describe("VO2 evidence aggregation", () => {
  it("selects the deterministic median of three comparable readings within 14 days", () => {
    expect(aggregateVo2([
      { id: "c", capturedAt: "2026-01-12T08:00:00Z", value: "42", method: "watch", deviceModel: "A" },
      { id: "a", capturedAt: "2026-01-01T08:00:00Z", value: "40", method: "watch", deviceModel: "A" },
      { id: "b", capturedAt: "2026-01-06T08:00:00Z", value: "44", method: "watch", deviceModel: "A" },
    ])).toEqual({ status: "eligible", value: "42", selectedIds: ["a", "b", "c"] });
  });
  it("does not invent missing repeats or accept method/device mismatch", () => {
    expect(aggregateVo2([{ id: "a", capturedAt: "2026-01-01T00:00:00Z", value: "40", method: "watch", deviceModel: "A" }])).toEqual({ status: "provisional", value: null, reasons: ["vo2_minimum_three_readings"] });
    expect(aggregateVo2([
      { id: "a", capturedAt: "2026-01-01T00:00:00Z", value: "40", method: "watch", deviceModel: "A" },
      { id: "b", capturedAt: "2026-01-02T00:00:00Z", value: "41", method: "watch", deviceModel: "B" },
      { id: "c", capturedAt: "2026-01-03T00:00:00Z", value: "42", method: "cpet" },
    ]).status).toBe("provisional");
  });
});

describe("blood-pressure block aggregation", () => {
  it("discards day one and averages remaining paired components", () => {
    const readings = [
      { id: "d1", capturedAt: "2026-01-01T08:00:00Z", systolic: "180", diastolic: "110", day: 1 },
      { id: "d1b", capturedAt: "2026-01-01T08:01:00Z", systolic: "178", diastolic: "108", day: 1 },
      { id: "d2a", capturedAt: "2026-01-02T08:00:00Z", systolic: "120", diastolic: "80", day: 2 },
      { id: "d2b", capturedAt: "2026-01-02T08:01:00Z", systolic: "122", diastolic: "82", day: 2 },
      { id: "d3a", capturedAt: "2026-01-03T08:00:00Z", systolic: "124", diastolic: "84", day: 3 },
      { id: "d3b", capturedAt: "2026-01-03T08:01:00Z", systolic: "126", diastolic: "86", day: 3 },
      { id: "d4a", capturedAt: "2026-01-04T08:00:00Z", systolic: "128", diastolic: "88", day: 4 },
      { id: "d4b", capturedAt: "2026-01-04T08:01:00Z", systolic: "130", diastolic: "90", day: 4 },
    ];
    expect(aggregateBloodPressure(readings)).toMatchObject({ status: "eligible", systolic: "125", diastolic: "85", selectedIds: ["d2a", "d2b", "d3a", "d3b", "d4a", "d4b"] });
  });
  it("requires at least four days and paired readings", () => {
    expect(aggregateBloodPressure([{ id: "x", capturedAt: "2026-01-01T00:00:00Z", systolic: "120", diastolic: "80", day: 1 }]).status).toBe("provisional");
  });
});

describe("sleep evidence aggregation", () => {
  const complete = Array.from({ length: 10 }, (_, index) => ({
    id: `s${index + 1}`,
    date: `2026-01-${String(index + 1).padStart(2, "0")}`,
    durationHours: 6.5,
    onsetMinute: index % 2 ? 30 : 1430,
    wakeMinute: index % 2 ? 490 : 470,
  }));
  it("requires ten complete days in a 14-day window", () => {
    expect(aggregateSleepDays(complete.slice(0, 9), "duration-only")).toEqual({ status: "provisional", value: null, reasons: ["sleep_minimum_ten_complete_days"] });
  });
  it("averages daily duration scores rather than scoring average duration", () => {
    const days = complete.map((day, index) => ({ ...day, durationHours: index < 5 ? 4 : 8 }));
    expect(aggregateSleepDays(days, "duration-only")).toMatchObject({ status: "eligible", value: "50", durationScore: "50" });
  });
  it("combined mode requires timing fields", () => {
    const missingTiming = complete.map((day) => ({ id: day.id, date: day.date, durationHours: day.durationHours, wakeMinute: day.wakeMinute }));
    expect(aggregateSleepDays(missingTiming, "combined")).toEqual({ status: "provisional", value: null, reasons: ["sleep_timing_incomplete"] });
  });
  it("keeps shift-work combined scoring provisional until a group policy is approved", () => {
    expect(aggregateSleepDays(complete.map((day) => ({ ...day, shiftWork: true })), "combined")).toEqual({ status: "provisional", value: null, reasons: ["sleep_shift_work_policy_required"] });
  });
  it("uses intended local clock minutes across a daylight-saving offset change", () => {
    const dstDays = complete.map((day, index) => ({ ...day, onsetMinute: 30, wakeMinute: 480, timezoneOffsetMinutes: index < 5 ? -300 : -240 }));
    expect(aggregateSleepDays(dstDays, "combined")).toMatchObject({ status: "eligible", consistencyJ: "0" });
  });
});
