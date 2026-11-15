import { formatReading, readingChange, units } from "@/domain/dashboard/home";
import type { MarkerKey } from "@/domain/policies/config";
import { canonical, Decimal } from "@/domain/scoring/decimal";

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

/** Percentage change from baseline, per part for blood pressure, e.g. "+13.5%" or "−4.7%/−4.9%". */
export function percentChange(baseline: string | null, current: string | null): string | null {
  if (baseline === null || current === null) return null;
  const before = baseline.split("/");
  const after = current.split("/");
  if (before.length !== after.length || before.some((part) => new Decimal(part).isZero())) return null;
  return after.map((part, index) => {
    const change = new Decimal(part).minus(before[index]!).div(before[index]!).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP);
    return change.isZero() ? "0%" : `${change.isPositive() ? "+" : "−"}${change.abs().toString()}%`;
  }).join("/");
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
