import { formatReading, readingChange, units } from "@/domain/dashboard/home";
import { countsTowardScore } from "@/domain/evidence/review-policy";
import type { MarkerKey } from "@/domain/policies/config";
import { canonical, Decimal } from "@/domain/scoring/decimal";
import { sourceMarkers } from "@/domain/policies/markers";

/** One marker's progress through the season, as on the Progress screen (brief §16). */
export type ProgressBlock = {
  marker: MarkerKey;
  counted: boolean;
  unit: string;
  baselineReading: string | null; currentReading: string | null; change: string | null; percentChange: string | null;
  baselineScore: string | null; currentScore: string | null;
  /** Health points the change earned: the marker's applied weight times the change in marker score. Negative when points were lost. */
  healthPoints: string | null;
};

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** Percentage change from baseline, e.g. "+13.5%" or "−4.7%". */
export function percentChange(baseline: string | null, current: string | null): string | null {
  if (baseline === null || current === null || new Decimal(baseline).isZero()) return null;
  const change = new Decimal(current).minus(baseline).div(baseline).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP);
  return change.isZero() ? "0%" : `${change.isPositive() ? "+" : "−"}${change.abs().toString()}%`;
}

/** The graph ranges the brief lists: 30 days, 90 days, 6 months, 12 months and all time. */
export const graphRanges = ["30d", "90d", "6m", "12m", "all"] as const;
export type GraphRange = (typeof graphRanges)[number];
export const graphRangeLabels: Record<GraphRange, string> = { "30d": "30 days", "90d": "90 days", "6m": "6 months", "12m": "12 months", all: "All time" };

export function parseGraphRange(value: unknown): GraphRange {
  return graphRanges.includes(value as GraphRange) ? (value as GraphRange) : "90d";
}

/** One reading on a marker graph. `counted` is false for readings that no longer count (expired or outside the scoring window). */
export type GraphPoint = { id: string; date: string; value: number; counted: boolean };
export type MarkerGraph = { marker: MarkerKey; unit: string; from: string; to: string; points: GraphPoint[]; baseline: number | null };
export type ScorePoint = { date: string; score: number };
export type ScoreGraph = { from: string; to: string; points: ScorePoint[] };

/**
 * A stored measurement as the graphs read it. The review fields, when given, leave out readings that do not count
 * towards a score (rejected, or flagged and waiting for a reviewer), as the calculation does.
 */
export type GraphReading = { id: string; marker: string; capturedAt: Date; normalizedPayload: unknown; supersedesId: string | null; reviewDecision?: string | null; intakeFlags?: readonly string[] };

const passesReview = (reading: GraphReading) => countsTowardScore({ latestDecision: reading.reviewDecision ?? null, flags: reading.intakeFlags ?? [] });

/**
 * The readings a friend's graphs may show: those captured since the season started plus any scored in it (a
 * pre-season baseline reading counts), and none once the friend has withdrawn health-data consent.
 */
export function peerGraphReadings<T extends GraphReading>(readings: readonly T[], input: { trace: unknown; seasonStartsOn: string; healthDataWithdrawn: boolean }): T[] {
  if (input.healthDataWithdrawn) return [];
  const markers = record(record(input.trace).markers);
  const scored = new Set(Object.values(markers).flatMap((entry) => ["baselineSelectedIds", "currentSelectedIds"].flatMap((key) => {
    const ids = record(entry)[key];
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  })));
  return readings.filter((reading) => scored.has(reading.id) || day(reading.capturedAt) >= input.seasonStartsOn.slice(0, 10));
}

/** Graphs plot the reading as recorded, so waist is shown in centimetres rather than as a ratio. */
const graphUnits: Record<MarkerKey, string> = { ...units, waist_height: "cm" };

const day = (date: Date): string => date.toISOString().slice(0, 10);

/** Month ranges start on the same day N months earlier, clamped to the last day of a shorter target month. */
function rangeStart(range: GraphRange, now: Date): Date | null {
  if (range === "all") return null;
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const dayOfMonth = now.getUTCDate();
  if (range === "30d") return new Date(Date.UTC(year, month, dayOfMonth - 30));
  if (range === "90d") return new Date(Date.UTC(year, month, dayOfMonth - 90));
  const targetMonth = month - (range === "6m" ? 6 : 12);
  const lastDayOfTarget = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, targetMonth, Math.min(dayOfMonth, lastDayOfTarget)));
}

function readingValue(payload: unknown): number | null {
  const row = record(payload);
  const value = text(row.value) ?? text(row.durationHours);
  if (value === null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function window(range: GraphRange, now: Date, dates: string[]): { from: string; to: string; start: string | null } {
  const start = rangeStart(range, now);
  const to = day(now);
  if (start) return { from: day(start), to, start: day(start) };
  return { from: dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : to, to, start: null };
}

/**
 * Per active marker, the participant's readings over the selected range, the counted ones marked apart from those that
 * no longer count, with superseded readings left out, and the baseline value as a line in the readings' own units.
 */
export function buildMarkerGraphs(input: { readings: GraphReading[]; trace: unknown; activeMarkers: MarkerKey[]; range: GraphRange; now: Date }): MarkerGraph[] {
  const trace = record(input.trace);
  const markers = record(trace.markers);
  const superseded = new Set(input.readings.flatMap((reading) => (reading.supersedesId ? [reading.supersedesId] : [])));
  const live = input.readings.filter((reading) => !superseded.has(reading.id) && passesReview(reading));
  return input.activeMarkers.map((marker) => {
    const scored = record(markers[marker]);
    const ids = (value: unknown) => new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
    const counted = ids(scored.currentSelectedIds);
    const baselineIds = ids(scored.baselineSelectedIds);
    const all = live
      .filter((reading) => reading.marker === sourceMarkers[marker])
      .flatMap((reading) => { const value = readingValue(reading.normalizedPayload); return value === null ? [] : [{ reading, value }]; });
    const baselineValues = all.filter(({ reading }) => baselineIds.has(reading.id)).map(({ value }) => value);
    const baseline = baselineValues.length ? baselineValues.reduce((sum, value) => sum + value, 0) / baselineValues.length : null;
    const range = window(input.range, input.now, all.map(({ reading }) => day(reading.capturedAt)));
    const points = all
      .filter(({ reading }) => range.start === null || day(reading.capturedAt) >= range.start)
      .sort((a, b) => a.reading.capturedAt.getTime() - b.reading.capturedAt.getTime())
      .map(({ reading, value }) => ({ id: reading.id, date: day(reading.capturedAt), value, counted: counted.has(reading.id) }));
    return { marker, unit: graphUnits[marker], from: range.from, to: range.to, points, baseline };
  });
}

/** The participant's overall score from each published update in the range, oldest first. Updates where they had no score are skipped. */
export function buildScoreGraph(input: { updates: Array<{ publishedAt: Date; overallScore: string | null }>; range: GraphRange; now: Date }): ScoreGraph {
  const scored = input.updates.flatMap((update) => (update.overallScore === null ? [] : [{ date: day(update.publishedAt), at: update.publishedAt.getTime(), score: Number(update.overallScore) }]));
  const range = window(input.range, input.now, scored.map((update) => update.date));
  const points = scored
    .filter((update) => range.start === null || update.date >= range.start)
    .sort((a, b) => a.at - b.at)
    .map(({ date, score }) => ({ date, score }));
  return { from: range.from, to: range.to, points };
}

export function buildProgressBlocks(input: { trace: unknown; activeMarkers: MarkerKey[] }): ProgressBlock[] {
  const trace = record(input.trace);
  const markers = record(trace.markers);
  const evidence = record(trace.evidence);
  return input.activeMarkers.map((marker) => {
    const scored = record(markers[marker]);
    const baselineReading = text(record(record(evidence.baseline)[marker]).reading);
    const currentReading = text(record(record(evidence.current)[marker]).reading);
    const baselineScore = text(scored.baselineScore);
    const currentScore = text(scored.currentScore);
    const counted = currentScore !== null;
    const compared = counted && baselineScore !== null;
    const weight = text(scored.weight);
    return {
      marker, counted, unit: units[marker],
      baselineReading: formatReading(marker, baselineReading), currentReading: formatReading(marker, currentReading),
      change: counted ? readingChange(marker, baselineReading, currentReading) : null,
      percentChange: counted ? percentChange(baselineReading, currentReading) : null,
      baselineScore: counted ? baselineScore : null, currentScore,
      healthPoints: compared && weight !== null ? canonical(new Decimal(currentScore).minus(baselineScore!).times(weight).div(100)) : null,
    };
  });
}
