import { describe, expect, it } from "vitest";

import { mapWhoopRecoveries, mapWhoopSleeps, type WhoopRecovery, type WhoopSleep } from "@/server/integrations/whoop/map";

// Shaped like WHOOP's documented v2 schema (developer.whoop.com/api); replace with recorded payloads once the app exists.
const sleep = (overrides: Partial<WhoopSleep> = {}): WhoopSleep => ({
  id: "ecfc6a15-4661-442f-a9a4-f160dd7afae8",
  cycle_id: 93845,
  user_id: 10129,
  created_at: "2026-12-01T02:10:00.000Z",
  updated_at: "2026-12-01T03:00:00.000Z",
  start: "2026-11-30T18:30:00.000Z",
  end: "2026-12-01T02:15:00.000Z",
  timezone_offset: "+05:00",
  nap: false,
  score_state: "SCORED",
  score: {
    stage_summary: {
      total_in_bed_time_milli: 27_900_000,
      total_awake_time_milli: 1_800_000,
      total_no_data_time_milli: 0,
      total_light_sleep_time_milli: 14_000_000,
      total_slow_wave_sleep_time_milli: 6_000_000,
      total_rem_sleep_time_milli: 6_100_000,
      sleep_cycle_count: 4,
      disturbance_count: 9,
    },
    sleep_efficiency_percentage: 93.5,
  },
  ...overrides,
});

const recovery = (overrides: Partial<WhoopRecovery> = {}): WhoopRecovery => ({
  cycle_id: 93845,
  sleep_id: "ecfc6a15-4661-442f-a9a4-f160dd7afae8",
  user_id: 10129,
  created_at: "2026-12-01T03:00:00.000Z",
  updated_at: "2026-12-01T03:00:00.000Z",
  score_state: "SCORED",
  score: { user_calibrating: false, recovery_score: 61, resting_heart_rate: 54, hrv_rmssd_milli: 41.2, spo2_percentage: 96.1, skin_temp_celsius: 33.4 },
  ...overrides,
});

describe("WHOOP sleep mapping", () => {
  it("turns a scored night into a sleep measurement of time in bed minus time awake, in the sleep's local time", () => {
    expect(mapWhoopSleeps([sleep()])).toEqual([{
      sourceRecordId: "whoop:sleep:ecfc6a15-4661-442f-a9a4-f160dd7afae8",
      // 7h45m in bed, 30m awake: 435 minutes. Onset 23:30 and wake 07:15 at +05:00, so the sleep belongs to 1 December.
      measurement: { marker: "sleep", duration: "435", unit: "minutes", sleepDate: "2026-12-01", onsetMinute: 1410, wakeMinute: 435, timezoneOffsetMinutes: 300 },
      capturedAt: "2026-12-01T02:15:00.000Z",
      method: "Wearable",
      deviceModel: "WHOOP",
      sourcePayload: { whoopSleepId: "ecfc6a15-4661-442f-a9a4-f160dd7afae8", timezoneOffset: "+05:00", stageSummary: sleep().score!.stage_summary },
    }]);
  });

  it("keeps fractional minutes and handles western offsets", () => {
    const [mapped] = mapWhoopSleeps([sleep({
      start: "2026-12-01T04:10:00.000Z", end: "2026-12-01T12:40:30.000Z", timezone_offset: "-05:00",
      score: { stage_summary: { ...sleep().score!.stage_summary, total_in_bed_time_milli: 30_630_000, total_awake_time_milli: 1_200_000 } },
    })]);
    expect(mapped!.measurement).toEqual({ marker: "sleep", duration: "490.5", unit: "minutes", sleepDate: "2026-12-01", onsetMinute: 1390, wakeMinute: 460, timezoneOffsetMinutes: -300 });
  });

  it("skips naps, unscored nights and nights with no time asleep", () => {
    expect(mapWhoopSleeps([
      sleep({ id: "nap", nap: true }),
      sleep({ id: "pending", score_state: "PENDING_SCORE", score: undefined }),
      sleep({ id: "unscorable", score_state: "UNSCORABLE", score: undefined }),
      sleep({ id: "awake", score: { stage_summary: { ...sleep().score!.stage_summary, total_awake_time_milli: 27_900_000 } } }),
    ])).toEqual([]);
  });
});

describe("WHOOP recovery mapping", () => {
  it("records each scored recovery's resting heart rate against the local date its sleep ended", () => {
    expect(mapWhoopRecoveries([recovery()], [sleep()])).toEqual([{
      metric: "resting_heart_rate",
      localDate: "2026-12-01",
      value: "54",
      sourceRecordId: "whoop:recovery:ecfc6a15-4661-442f-a9a4-f160dd7afae8",
      sourcePayload: { whoopSleepId: "ecfc6a15-4661-442f-a9a4-f160dd7afae8", whoopCycleId: 93845, userCalibrating: false },
    }]);
  });

  it("skips unscored recoveries and recoveries whose sleep was not fetched, and keeps the later night when two share a date", () => {
    const earlySleep = sleep({ id: "early", start: "2026-11-30T17:00:00.000Z", end: "2026-11-30T20:00:00.000Z" });
    const values = mapWhoopRecoveries([
      recovery({ sleep_id: "early", score: { ...recovery().score!, resting_heart_rate: 60 } }),
      recovery(),
      recovery({ sleep_id: "missing" }),
      recovery({ sleep_id: "early", score_state: "PENDING_SCORE", score: undefined }),
    ], [earlySleep, sleep()]);
    expect(values.map((value) => [value.localDate, value.value])).toEqual([["2026-12-01", "54"]]);
  });
});
