import { canonical, Decimal } from "@/domain/scoring/decimal";
import { combineSleepScores, scoreSleepConsistency, scoreSleepDuration } from "@/domain/scoring/sleep";
import { DAY_MS } from "@/domain/dates";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";

import { restingHeartRateSummaryMethods, vo2SingleTestMethods } from "./methods";

/** Used when a caller gives no rule; the configured rule always wins. */
const defaults = defaultEvidenceRules();

export type TimedReading = { id: string; capturedAt: string; value: string; method: string; deviceModel?: string };
export type AggregateResult = { status: "eligible"; value: string; selectedIds: string[] } | { status: "provisional"; value: null; reasons: string[] };

export function aggregateWaistDuplicates(readings: Array<{ id: string; capturedAt: string; waistCm: string; protocol: string; heightCm: string; heightProfileVersion: string }>, maximumDifferenceCm: string, requiredCount = defaults.waist_height.minimumReadings): AggregateResult {
  if (readings.length !== requiredCount) return provisional("waist_required_readings");
  const ordered = [...readings].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt) || a.id.localeCompare(b.id));
  if (new Set(ordered.map((reading) => reading.protocol)).size !== 1) return provisional("waist_protocol_mismatch");
  if (new Set(ordered.map((reading) => `${reading.heightCm}|${reading.heightProfileVersion}`)).size !== 1) return provisional("waist_height_lineage_mismatch");
  const values = ordered.map((reading) => new Decimal(reading.waistCm));
  if (Decimal.max(...values).minus(Decimal.min(...values)).gt(maximumDifferenceCm)) return provisional("waist_duplicate_spread_exceeded");
  return { status: "eligible", value: canonical(mean(values)), selectedIds: ordered.map((reading) => reading.id) };
}

export function aggregateBodyFat(readings: Array<{ id: string; capturedAt: string; percent: string; method: string; instrument: string; conditionKey: string }>, minimumCount: number): AggregateResult {
  if (!Number.isInteger(minimumCount) || minimumCount < 1) throw new RangeError("body-fat minimum count must be a positive integer");
  if (readings.length < minimumCount) return provisional("body_fat_minimum_count");
  const ordered = [...readings].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt) || a.id.localeCompare(b.id));
  const signature = `${ordered[0]!.method}|${ordered[0]!.instrument}|${ordered[0]!.conditionKey}`;
  if (ordered.some((reading) => `${reading.method}|${reading.instrument}|${reading.conditionKey}` !== signature)) return provisional("body_fat_comparability_mismatch");
  return { status: "eligible", value: canonical(mean(ordered.map((reading) => new Decimal(reading.percent)))), selectedIds: ordered.map((reading) => reading.id) };
}

const provisional = (reason: string): AggregateResult => ({ status: "provisional", value: null, reasons: [reason] });
const mean = (values: Decimal[]): Decimal => Decimal.sum(...values).div(values.length);
function median(values: Decimal[]): Decimal {
  const sorted = [...values].sort((a, b) => a.cmp(b));
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : sorted[middle - 1]!.plus(sorted[middle]!).div(2);
}

export function aggregateVo2(all: TimedReading[], rule: { wearableMinimumReadings?: number; maximumSpanDays?: number } = {}): AggregateResult {
  const tests = all.filter((reading) => vo2SingleTestMethods.includes(reading.method));
  const readings = tests.length ? tests : all;
  if (!tests.length && readings.length < (rule.wearableMinimumReadings ?? defaults.vo2.wearable.minimumReadings)) return provisional("vo2_minimum_readings");
  const ordered = [...readings].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt) || a.id.localeCompare(b.id));
  if (new Date(ordered.at(-1)!.capturedAt).getTime() - new Date(ordered[0]!.capturedAt).getTime() > (rule.maximumSpanDays ?? defaults.vo2.wearable.windowDays) * DAY_MS) return provisional("vo2_window_exceeded");
  const signature = `${ordered[0]!.method}|${ordered[0]!.deviceModel ?? ""}`;
  if (ordered.some((reading) => `${reading.method}|${reading.deviceModel ?? ""}` !== signature)) return provisional("vo2_method_or_device_mismatch");
  return { status: "eligible", value: canonical(median(ordered.map((reading) => new Decimal(reading.value)))), selectedIds: ordered.map((reading) => reading.id) };
}

export function aggregateRestingHeartRate(all: Array<TimedReading & { date: string }>, minimumMornings = defaults.resting_heart_rate.minimumReadings): AggregateResult {
  const ordered = [...all].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt) || a.id.localeCompare(b.id));
  const summary = ordered.filter((reading) => restingHeartRateSummaryMethods.includes(reading.method)).at(-1);
  if (summary) return { status: "eligible", value: canonical(new Decimal(summary.value)), selectedIds: [summary.id] };
  // One reading per morning (the first), so repeat readings on one morning can't outvote the others.
  const mornings = ordered.filter((reading, index) => ordered.findIndex((other) => other.date === reading.date) === index);
  if (mornings.length < minimumMornings) return provisional("resting_heart_rate_minimum_mornings");
  return { status: "eligible", value: canonical(median(mornings.map((reading) => new Decimal(reading.value)))), selectedIds: mornings.map((reading) => reading.id) };
}

function populationSd(values: number[]): string {
  const decimals = values.map((value) => new Decimal(value));
  const average = mean(decimals);
  return canonical(Decimal.sqrt(mean(decimals.map((value) => value.minus(average).pow(2)))));
}

export function aggregateSleepDays(days: Array<{ id: string; date: string; durationHours: number; onsetMinute?: number; wakeMinute?: number; timezoneOffsetMinutes?: number; shiftWork?: boolean }>, mode: "duration-only" | "combined", rule: { minimumDays?: number; windowDays?: number } = {}): AggregateResult & { consistencyJ?: string; durationScore?: string } {
  const ordered = [...days].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const minimumDays = rule.minimumDays ?? defaults.sleep.minimumReadings;
  if (ordered.length < minimumDays || new Set(ordered.map((day) => day.date)).size < minimumDays) return provisional("sleep_minimum_complete_days");
  if (new Date(`${ordered.at(-1)!.date}T00:00:00Z`).getTime() - new Date(`${ordered[0]!.date}T00:00:00Z`).getTime() > ((rule.windowDays ?? defaults.sleep.windowDays) - 1) * DAY_MS) return provisional("sleep_window_exceeded");
  const durationScore = canonical(mean(ordered.map((day) => new Decimal(scoreSleepDuration(day.durationHours)))));
  const selectedIds = ordered.map((day) => day.id);
  if (mode === "duration-only") return { status: "eligible", value: durationScore, durationScore, selectedIds };
  if (ordered.some((day) => day.shiftWork)) return provisional("sleep_shift_work_policy_required");
  if (ordered.some((day) => day.onsetMinute === undefined || day.wakeMinute === undefined)) return provisional("sleep_timing_incomplete");
  const onsetSd = new Decimal(populationSd(ordered.map((day) => day.onsetMinute! > 720 ? day.onsetMinute! - 1440 : day.onsetMinute!)));
  const wakeSd = new Decimal(populationSd(ordered.map((day) => day.wakeMinute!)));
  const consistencyJ = canonical(onsetSd.plus(wakeSd).div(2));
  const value = combineSleepScores(durationScore, scoreSleepConsistency(Number(consistencyJ)));
  return { status: "eligible", value, durationScore, consistencyJ, selectedIds };
}
