/**
 * Pure WHOOP v2 → provider-neutral mapping (spec "WHOOP sync"; guide §3.4). No I/O: the client fetches, the ingest stores.
 * Types cover only the fields we read from WHOOP's documented v2 schema.
 */
import type { SyncedDailyValue, SyncedMeasurement } from "@/server/integrations/synced-types";

type ScoreState = "SCORED" | "PENDING_SCORE" | "UNSCORABLE";

export type WhoopSleep = {
  id: string;
  cycle_id: number;
  user_id: number;
  created_at: string;
  updated_at: string;
  start: string;
  end: string;
  /** "+05:00", "-05:00" or "Z". */
  timezone_offset: string;
  nap: boolean;
  score_state: ScoreState;
  score?: {
    stage_summary: {
      total_in_bed_time_milli: number;
      total_awake_time_milli: number;
      total_no_data_time_milli?: number;
      total_light_sleep_time_milli?: number;
      total_slow_wave_sleep_time_milli?: number;
      total_rem_sleep_time_milli?: number;
      sleep_cycle_count?: number;
      disturbance_count?: number;
    };
    [extra: string]: unknown;
  };
};

export type WhoopRecovery = {
  cycle_id: number;
  /** The sleep this recovery was scored from; also the id a recovery webhook carries. */
  sleep_id: string;
  user_id: number;
  created_at: string;
  updated_at: string;
  score_state: ScoreState;
  score?: { user_calibrating: boolean; recovery_score: number; resting_heart_rate: number; [extra: string]: unknown };
};

const MINUTE_MS = 60_000;

/** Minutes east of UTC for a WHOOP offset such as "+05:30", "-05:00" or "Z". */
export function offsetMinutes(offset: string): number {
  if (offset === "Z") return 0;
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(offset);
  if (!match) throw new RangeError(`Unrecognised WHOOP timezone offset: ${offset}`);
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}

/** The local calendar date and minute of the day of an instant at a fixed offset. */
function localTime(instant: string, offset: number): { date: string; minute: number } {
  const local = new Date(Date.parse(instant) + offset * MINUTE_MS);
  return { date: local.toISOString().slice(0, 10), minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** Whole minutes stay whole; anything finer keeps one decimal place. */
const minutesText = (milli: number) => String(Math.round((milli / MINUTE_MS) * 10) / 10);

/** Scored, non-nap sleeps as sleep measurements: duration is time in bed minus time awake, in the sleep's local time. */
export function mapWhoopSleeps(sleeps: readonly WhoopSleep[]): SyncedMeasurement[] {
  return sleeps.flatMap((sleep) => {
    if (sleep.nap || sleep.score_state !== "SCORED" || !sleep.score) return [];
    const stages = sleep.score.stage_summary;
    const asleepMilli = stages.total_in_bed_time_milli - stages.total_awake_time_milli;
    if (!(asleepMilli > 0)) return [];
    const offset = offsetMinutes(sleep.timezone_offset);
    const onset = localTime(sleep.start, offset);
    const wake = localTime(sleep.end, offset);
    return [{
      sourceRecordId: `whoop:sleep:${sleep.id}`,
      measurement: { marker: "sleep", duration: minutesText(asleepMilli), unit: "minutes", sleepDate: wake.date, onsetMinute: onset.minute, wakeMinute: wake.minute, timezoneOffsetMinutes: offset },
      capturedAt: sleep.end,
      method: "Wearable",
      deviceModel: "WHOOP",
      sourcePayload: { whoopSleepId: sleep.id, timezoneOffset: sleep.timezone_offset, stageSummary: stages },
    }];
  });
}

/**
 * Scored recoveries' resting heart rate as raw daily values, dated by the local date their sleep ended. A recovery whose
 * sleep is not in `sleeps` is skipped (the next poll's overlapping window picks it up). When two recoveries land on one
 * date, the later-ending sleep wins.
 */
export function mapWhoopRecoveries(recoveries: readonly WhoopRecovery[], sleeps: readonly WhoopSleep[]): SyncedDailyValue[] {
  const sleepsById = new Map(sleeps.map((sleep) => [sleep.id, sleep]));
  const byDate = new Map<string, { endsAt: number; value: SyncedDailyValue }>();
  for (const recovery of recoveries) {
    const sleep = sleepsById.get(recovery.sleep_id);
    if (recovery.score_state !== "SCORED" || !recovery.score || !sleep) continue;
    const localDate = localTime(sleep.end, offsetMinutes(sleep.timezone_offset)).date;
    const endsAt = Date.parse(sleep.end);
    const current = byDate.get(localDate);
    if (current && current.endsAt >= endsAt) continue;
    byDate.set(localDate, {
      endsAt,
      value: {
        metric: "resting_heart_rate",
        localDate,
        value: String(recovery.score.resting_heart_rate),
        sourceRecordId: `whoop:recovery:${recovery.sleep_id}`,
        sourcePayload: { whoopSleepId: recovery.sleep_id, whoopCycleId: recovery.cycle_id, userCalibrating: recovery.score.user_calibrating },
      },
    });
  }
  return [...byDate.values()].map((entry) => entry.value).sort((a, b) => a.localDate.localeCompare(b.localDate));
}
