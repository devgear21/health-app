import type { MarkerKey } from "@/domain/policies/config";
import { canonical, Decimal } from "@/domain/scoring/decimal";

/** One marker on the home screen. Everything is display-ready except the score and contribution, which stay exact. */
export type HomeMarkerRow = {
  marker: MarkerKey;
  /** Whether the marker counts towards this participant's score. */
  counted: boolean;
  reading: string | null; unit: string; baselineReading: string | null; change: string | null;
  score: string | null;
  /** Points this marker adds to the participant's overall score; the rows add up to it. */
  contribution: string | null;
};
export type ImproveNext = { kind: "missing"; marker: MarkerKey } | { kind: "opportunity"; marker: MarkerKey; points: string };

export const units: Record<MarkerKey, string> = { vo2: "ml/kg/min", waist_height: "", hba1c: "%", resting_heart_rate: "bpm", body_fat: "%", sleep: "h" };
const decimalPlaces: Record<MarkerKey, number> = { vo2: 1, waist_height: 2, hba1c: 1, resting_heart_rate: 0, body_fat: 1, sleep: 1 };

type Trace = { status?: unknown; markers?: unknown; missingMarkers?: unknown; evidence?: unknown };
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

function rounded(value: Decimal, places: number): string {
  return value.toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toString();
}

export function formatReading(marker: MarkerKey, reading: string | null): string | null {
  if (reading === null) return null;
  return rounded(new Decimal(reading), decimalPlaces[marker]);
}

/** The change from baseline to current reading in the marker's own units, e.g. "+5" or "−0.4". */
export function readingChange(marker: MarkerKey, baseline: string | null, current: string | null): string | null {
  if (baseline === null || current === null) return null;
  const change = new Decimal(rounded(new Decimal(current).minus(baseline), decimalPlaces[marker]));
  return change.isZero() ? "0" : `${change.isPositive() ? "+" : "−"}${change.abs().toString()}`;
}

export function buildHomeMarkers(input: { trace: unknown; activeMarkers: MarkerKey[]; healthShare: string; improvementShare: string }): HomeMarkerRow[] {
  const trace = record(input.trace) as Trace;
  const markers = record(trace.markers);
  const evidence = record(trace.evidence);
  const baseline = record(evidence.baseline);
  const current = record(evidence.current);
  return input.activeMarkers.map((marker) => {
    const scored = record(markers[marker]);
    const counted = typeof scored.currentScore === "string";
    const baselineReading = text(record(baseline[marker]).reading);
    const currentReading = text(record(current[marker]).reading);
    const contribution = counted && typeof scored.weightedHealth === "string" && typeof scored.weightedImprovement === "string"
      ? canonical(new Decimal(scored.weightedHealth).times(input.healthShare).plus(new Decimal(scored.weightedImprovement).times(input.improvementShare)).div(100))
      : null;
    return {
      marker, counted,
      reading: formatReading(marker, currentReading), unit: units[marker],
      baselineReading: counted ? formatReading(marker, baselineReading) : null,
      change: counted ? readingChange(marker, baselineReading, currentReading) : null,
      score: counted ? (scored.currentScore as string) : text(record(current[marker]).score),
      contribution,
    };
  });
}

export type ExpiringMarker = { marker: MarkerKey; expiresOn: string };

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Counted markers whose evidence stops counting within the next `days` days (from today, inclusive), soonest first. */
export function expiringSoon(input: { trace: unknown; today: string; activeMarkers: MarkerKey[]; days?: number }): ExpiringMarker[] {
  const current = record(record(record(input.trace).evidence).current);
  const until = addDays(input.today, input.days ?? 7);
  return input.activeMarkers.flatMap((marker) => {
    const entry = record(current[marker]);
    const expiresOn = text(entry.expiresOn);
    return entry.eligibility !== "provisional" && expiresOn && expiresOn >= input.today && expiresOn <= until ? [{ marker, expiresOn }] : [];
  }).sort((left, right) => left.expiresOn.localeCompare(right.expiresOn));
}

/**
 * What the participant could most usefully improve next: a marker that is not counting yet, or else the counted marker
 * with the most points still available on their overall score.
 */
export function improveNext(input: { trace: unknown; healthShare: string }): ImproveNext | null {
  const trace = record(input.trace) as Trace;
  if (trace.status !== "eligible") return null;
  const markers = record(trace.markers);
  const missing = Array.isArray(trace.missingMarkers) ? trace.missingMarkers.filter((marker): marker is MarkerKey => typeof marker === "string") : [];
  if (missing.length) return { kind: "missing", marker: missing[0]! };
  let best: { marker: MarkerKey; points: Decimal } | null = null;
  for (const [marker, value] of Object.entries(markers)) {
    const entry = record(value);
    if (typeof entry.weight !== "string" || typeof entry.currentScore !== "string") continue;
    const points = new Decimal(entry.weight).times(new Decimal(100).minus(entry.currentScore)).div(100).times(input.healthShare).div(100);
    if (!best || points.gt(best.points)) best = { marker: marker as MarkerKey, points };
  }
  return best && best.points.gte("0.05") ? { kind: "opportunity", marker: best.marker, points: canonical(best.points) } : null;
}
