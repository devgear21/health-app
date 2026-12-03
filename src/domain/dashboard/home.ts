import type { MarkerKey } from "@/domain/policies/config";
import { canonical, Decimal } from "@/domain/scoring/decimal";
import { addDays } from "@/domain/dates";
import { warningLeadDays } from "@/domain/scheduling/whats-due";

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

/** A reading with its unit: "%" attaches directly ("24.1%"), other units follow a space ("62 bpm"), and a blank unit adds nothing. */
export function withUnit(reading: string | null, unit: string): string {
  if (reading === null) return "—";
  return unit === "%" ? `${reading}%` : unit ? `${reading} ${unit}` : reading;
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


/**
 * Counted markers whose evidence stops counting within their warning lead (from today, inclusive), soonest first: the
 * same days the expiry warning covers, so the list and the warnings agree.
 */
export function expiringSoon(input: { trace: unknown; today: string; activeMarkers: MarkerKey[] }): ExpiringMarker[] {
  const current = record(record(record(input.trace).evidence).current);
  return input.activeMarkers.flatMap((marker) => {
    const entry = record(current[marker]);
    const expiresOn = text(entry.expiresOn);
    const until = addDays(input.today, warningLeadDays(typeof entry.expiryWindowDays === "number" ? entry.expiryWindowDays : undefined));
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
  for (const marker of Object.keys(markers)) {
    const points = pointsLeft(markers, marker, input.healthShare);
    if (points && (!best || points.gt(best.points))) best = { marker: marker as MarkerKey, points };
  }
  return best && best.points.gte(WORTH_SHOWING) ? { kind: "opportunity", marker: best.marker, points: canonical(best.points) } : null;
}

/** Below this many overall points, a marker counts as having full points. */
const WORTH_SHOWING = "0.05";

function pointsLeft(markers: Record<string, unknown>, marker: string, healthShare: string): Decimal | null {
  const entry = record(markers[marker]);
  if (typeof entry.weight !== "string" || typeof entry.currentScore !== "string") return null;
  return new Decimal(entry.weight).times(new Decimal(100).minus(entry.currentScore)).div(100).times(healthShare).div(100);
}

/**
 * Overall points a counted marker could still add if its current-health score reached 100, or null when the marker is
 * not counted or already has (nearly) full points. Uses the same maths as `improveNext`.
 */
export function pointsAvailable(input: { trace: unknown; marker: MarkerKey; healthShare: string }): string | null {
  const points = pointsLeft(record(record(input.trace).markers), input.marker, input.healthShare);
  return points && points.gte(WORTH_SHOWING) ? canonical(points) : null;
}
