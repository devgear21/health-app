import { canonical, Decimal } from "@/domain/scoring/decimal";
import { combineSleepScores, scoreSleepConsistency, scoreSleepDuration } from "@/domain/scoring/sleep";
import { vo2SingleTestMethods } from "./methods";

export type TimedReading = { id: string; capturedAt: string; value: string; method: string; deviceModel?: string };
export type AggregateResult = { status: "eligible"; value: string; selectedIds: string[] } | { status: "provisional"; value: null; reasons: string[] };

export function aggregateWaistDuplicates(readings: Array<{ id: string; capturedAt: string; waistCm: string; protocol: string; heightCm: string; heightProfileVersion: string }>, maximumDifferenceCm: string): AggregateResult {
  if (readings.length !== 2) return provisional("waist_exactly_two_readings_required");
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

export function aggregateVo2(all: TimedReading[]): AggregateResult {
  const tests = all.filter((reading) => vo2SingleTestMethods.includes(reading.method));
  const readings = tests.length ? tests : all;
  if (!tests.length && readings.length < 3) return provisional("vo2_minimum_three_readings");
  const ordered = [...readings].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt) || a.id.localeCompare(b.id));
  if (new Date(ordered.at(-1)!.capturedAt).getTime() - new Date(ordered[0]!.capturedAt).getTime() > 14 * 24 * 60 * 60 * 1000) return provisional("vo2_window_exceeds_fourteen_days");
  const signature = `${ordered[0]!.method}|${ordered[0]!.deviceModel ?? ""}`;
  if (ordered.some((reading) => `${reading.method}|${reading.deviceModel ?? ""}` !== signature)) return provisional("vo2_method_or_device_mismatch");
  const values = ordered.map((reading) => new Decimal(reading.value)).sort((a, b) => a.cmp(b));
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[middle]! : values[middle - 1]!.plus(values[middle]!).div(2);
  return { status: "eligible", value: canonical(median), selectedIds: ordered.map((reading) => reading.id) };
}

export function aggregateBloodPressure(readings: Array<{ id: string; capturedAt: string; systolic: string; diastolic: string; day: number }>): AggregateResult & { systolic?: string; diastolic?: string } {
  const dayGroups = new Map<number, typeof readings>();
  for (const reading of readings) dayGroups.set(reading.day, [...(dayGroups.get(reading.day) ?? []), reading]);
  if (dayGroups.size < 4 || [...dayGroups.values()].some((group) => group.length < 2)) return provisional("blood_pressure_incomplete_four_day_block");
  const selected = readings.filter((reading) => reading.day !== 1).sort((a, b) => a.capturedAt.localeCompare(b.capturedAt) || a.id.localeCompare(b.id));
  if (!selected.length) return provisional("blood_pressure_no_readings_after_day_one");
  const systolic = canonical(mean(selected.map((reading) => new Decimal(reading.systolic))));
  const diastolic = canonical(mean(selected.map((reading) => new Decimal(reading.diastolic))));
  return { status: "eligible", value: `${systolic}/${diastolic}`, systolic, diastolic, selectedIds: selected.map((reading) => reading.id) };
}

function populationSd(values: number[]): string {
  const decimals = values.map((value) => new Decimal(value));
  const average = mean(decimals);
  return canonical(Decimal.sqrt(mean(decimals.map((value) => value.minus(average).pow(2)))));
}

export function aggregateSleepDays(days: Array<{ id: string; date: string; durationHours: number; onsetMinute?: number; wakeMinute?: number; timezoneOffsetMinutes?: number; shiftWork?: boolean }>, mode: "duration-only" | "combined"): AggregateResult & { consistencyJ?: string; durationScore?: string } {
  const ordered = [...days].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  if (ordered.length < 10 || new Set(ordered.map((day) => day.date)).size < 10) return provisional("sleep_minimum_ten_complete_days");
  if (new Date(`${ordered.at(-1)!.date}T00:00:00Z`).getTime() - new Date(`${ordered[0]!.date}T00:00:00Z`).getTime() > 13 * 24 * 60 * 60 * 1000) return provisional("sleep_window_exceeds_fourteen_days");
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
