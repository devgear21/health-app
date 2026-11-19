import type { MarkerKey } from "@/domain/policies/config";
import { Decimal } from "@/domain/scoring/decimal";

/** The scoring settings an administrator edits as form fields. Everything else in a configuration stays as JSON. */
export type ScoringFormValues = {
  weights: Record<MarkerKey, string>;
  healthShare: string;
  maintenanceCredit: string;
  progressMode: "protected" | "capped" | "original";
  progressGap: string;
  minimumMarkers: string;
  requiredMarkers: MarkerKey[];
};

export const formMarkers: MarkerKey[] = ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"];
export const formMarkerLabels: Record<MarkerKey, string> = { vo2: "VO₂ max", waist_height: "Waist-to-height", hba1c: "HbA1c", resting_heart_rate: "Resting heart rate", body_fat: "Body fat", sleep: "Sleep" };

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown, fallback: string): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback);
const markers = (value: unknown): MarkerKey[] => (Array.isArray(value) ? formMarkers.filter((marker) => value.includes(marker)) : []);
const number = (value: string): Decimal | null => (/^\d+(?:\.\d+)?$/.test(value.trim()) ? new Decimal(value.trim()) : null);

export function formValuesFromRules(rules: unknown): ScoringFormValues {
  const source = record(rules);
  const weights = record(source.weights);
  const active = markers(source.activeMarkers);
  const mode = source.progressMode;
  return {
    weights: Object.fromEntries(formMarkers.map((marker) => [marker, text(weights[marker], "0")])) as Record<MarkerKey, string>,
    healthShare: text(source.healthShare, "70"),
    maintenanceCredit: text(source.maintenanceCredit, "25"),
    progressMode: mode === "capped" || mode === "original" ? mode : "protected",
    progressGap: text(source.progressGap, "20"),
    minimumMarkers: text(source.minimumMarkers, String(active.length)),
    requiredMarkers: source.requiredMarkers === undefined ? active : markers(source.requiredMarkers),
  };
}

const activeMarkersOf = (values: ScoringFormValues) => formMarkers.filter((marker) => number(values.weights[marker])?.gt(0));

/** Plain-language problems with the form, empty when it can be saved. */
export function checkScoringForm(values: ScoringFormValues): string[] {
  const problems: string[] = [];
  const weights = formMarkers.map((marker) => number(values.weights[marker]));
  if (weights.some((weight) => weight === null)) problems.push("Every marker weight must be a number (use 0 to leave a marker out).");
  else {
    const total = Decimal.sum(...(weights as Decimal[]));
    if (!total.eq(100)) problems.push(`Marker weights add up to ${total.toString()}%; they must add up to 100%.`);
  }
  const health = number(values.healthShare);
  if (health === null || health.gt(100)) problems.push("Current health share must be between 0 and 100%.");
  const credit = number(values.maintenanceCredit);
  if (credit === null || credit.gt(100)) problems.push("Maintenance credit must be between 0 and 100 points.");
  const gap = number(values.progressGap);
  if (gap === null || gap.lte(0)) problems.push("Progress gap must be more than 0.");
  const active = activeMarkersOf(values);
  const minimum = Number(values.minimumMarkers);
  if (!Number.isInteger(minimum) || minimum < 1 || minimum > active.length) problems.push(`Markers needed to be ranked must be between 1 and ${active.length}.`);
  for (const marker of values.requiredMarkers) if (!active.includes(marker)) problems.push(`${formMarkerLabels[marker]} is required but has no weight.`);
  return problems;
}

/** The rules to save: the base configuration with the form's settings applied. A marker is active when its weight is above 0. */
export function rulesFromForm(values: ScoringFormValues, base: Record<string, unknown>): Record<string, unknown> {
  const active = activeMarkersOf(values);
  return {
    ...base,
    weights: Object.fromEntries(formMarkers.map((marker) => [marker, new Decimal(values.weights[marker]).toString()])),
    activeMarkers: active,
    healthShare: new Decimal(values.healthShare).toString(),
    improvementShare: new Decimal(100).minus(values.healthShare).toString(),
    maintenanceCredit: new Decimal(values.maintenanceCredit).toString(),
    progressMode: values.progressMode,
    progressGap: new Decimal(values.progressGap).toString(),
    minimumMarkers: Number(values.minimumMarkers),
    requiredMarkers: values.requiredMarkers.filter((marker) => active.includes(marker)),
  };
}
