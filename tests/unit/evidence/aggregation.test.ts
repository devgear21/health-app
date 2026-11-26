import { describe, expect, it } from "vitest";
import { aggregateRestingHeartRate, aggregateSleepDays, aggregateVo2 } from "@/domain/evidence/aggregation";

describe("VO2 evidence aggregation", () => {
  it("selects the deterministic median of three comparable readings within 14 days", () => {
    expect(aggregateVo2([
      { id: "c", capturedAt: "2026-01-12T08:00:00Z", value: "42", method: "watch", deviceModel: "A" },
      { id: "a", capturedAt: "2026-01-01T08:00:00Z", value: "40", method: "watch", deviceModel: "A" },
      { id: "b", capturedAt: "2026-01-06T08:00:00Z", value: "44", method: "watch", deviceModel: "A" },
    ])).toEqual({ status: "eligible", value: "42", selectedIds: ["a", "b", "c"] });
  });
  it("does not invent missing repeats or accept method/device mismatch", () => {
    expect(aggregateVo2([{ id: "a", capturedAt: "2026-01-01T00:00:00Z", value: "40", method: "watch", deviceModel: "A" }])).toEqual({ status: "provisional", value: null, reasons: ["vo2_minimum_readings"] });
    expect(aggregateVo2([
      { id: "a", capturedAt: "2026-01-01T00:00:00Z", value: "40", method: "watch", deviceModel: "A" },
      { id: "b", capturedAt: "2026-01-02T00:00:00Z", value: "41", method: "watch", deviceModel: "B" },
      { id: "c", capturedAt: "2026-01-03T00:00:00Z", value: "42", method: "cpet" },
    ]).status).toBe("provisional");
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
    expect(aggregateSleepDays(complete.slice(0, 9), "duration-only")).toEqual({ status: "provisional", value: null, reasons: ["sleep_minimum_complete_days"] });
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

describe("evidence ordering across UTC offsets", () => {
  it("takes the latest resting heart rate summary by instant, not by timestamp text", () => {
    expect(aggregateRestingHeartRate([
      { id: "later", date: "2026-03-20", capturedAt: "2026-03-20T04:00:00Z", value: "60", method: "Wearable 30-day average" },
      { id: "earlier", date: "2026-03-20", capturedAt: "2026-03-20T08:00:00+05:00", value: "70", method: "Wearable 30-day average" }, // 03:00Z
    ])).toEqual({ status: "eligible", value: "60", selectedIds: ["later"] });
  });
  it("lists VO2 selected IDs in instant order", () => {
    expect(aggregateVo2([
      { id: "b", capturedAt: "2026-03-20T04:00:00Z", value: "42", method: "Laboratory test" },
      { id: "a", capturedAt: "2026-03-20T08:00:00+05:00", value: "40", method: "Laboratory test" }, // 03:00Z
    ])).toMatchObject({ status: "eligible", selectedIds: ["a", "b"] });
  });
});
