import type { MarkerKey } from "@/domain/policies/config";
import { defaultEvidenceRules, maximumWindowDays, minimumWindowDays, type EvidenceRules, type WindowRule } from "@/domain/policies/evidence-rules";
import { Decimal } from "@/domain/scoring/decimal";
import { markerLabels, markerOrder } from "./markers";

/** The scoring settings an administrator edits as form fields. Everything else in a configuration stays as JSON. */
export type ScoringFormValues = {
  weights: Record<MarkerKey, string>;
  healthShare: string;
  maintenanceCredit: string;
  progressMode: "protected" | "capped" | "original";
  progressGap: string;
  minimumMarkers: string;
  requiredMarkers: MarkerKey[];
  /** Each scoring window's length and minimum readings, as typed. */
  evidence: Record<EvidenceRow, { windowDays: string; minimumReadings: string }>;
  waistMaximumSpreadCm: string;
};

/** One form row per scoring window: VO₂ max has two, every other marker one. */
export type EvidenceRow = "vo2_single_test" | "vo2_wearable" | Exclude<MarkerKey, "vo2">;
export const evidenceRows: EvidenceRow[] = ["vo2_single_test", "vo2_wearable", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"];
export const evidenceRowLabels: Record<EvidenceRow, string> = {
  vo2_single_test: "VO₂ max (laboratory or treadmill test)", vo2_wearable: "VO₂ max (wearable estimate)", waist_height: "Waist-to-height", hba1c: "HbA1c",
  resting_heart_rate: "Resting heart rate (manual pulse mornings)", body_fat: "Body fat", sleep: "Sleep (nights)",
};

function windowRuleOf(rules: EvidenceRules, row: EvidenceRow): WindowRule {
  if (row === "vo2_single_test") return rules.vo2.singleTest;
  if (row === "vo2_wearable") return rules.vo2.wearable;
  return rules[row];
}

export const formMarkers: readonly MarkerKey[] = markerOrder;
export const formMarkerLabels: Record<MarkerKey, string> = markerLabels;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown, fallback: string): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback);
const markers = (value: unknown): MarkerKey[] => (Array.isArray(value) ? formMarkers.filter((marker) => value.includes(marker)) : []);
/** A typed number as a decimal, ignoring surrounding whitespace. Only call on a value `checkScoringForm` accepted. */
const decimal = (value: string): Decimal => new Decimal(value.trim());
const number = (value: string): Decimal | null => (/^\d+(?:\.\d+)?$/.test(value.trim()) ? decimal(value) : null);
const wholeNumber = (value: string): number | null => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : null);

/** A configuration's evidence rules, with defaults for anything missing (older configurations have none). */
function evidenceRulesOf(value: unknown): EvidenceRules {
  const defaults = defaultEvidenceRules();
  const source = record(value);
  const rule = (raw: unknown, fallback: WindowRule): WindowRule => {
    const given = record(raw);
    return {
      windowDays: typeof given.windowDays === "number" ? given.windowDays : fallback.windowDays,
      minimumReadings: typeof given.minimumReadings === "number" ? given.minimumReadings : fallback.minimumReadings,
    };
  };
  const vo2 = record(source.vo2);
  const waist = record(source.waist_height);
  return {
    vo2: { singleTest: rule(vo2.singleTest, defaults.vo2.singleTest), wearable: rule(vo2.wearable, defaults.vo2.wearable) },
    waist_height: { ...rule(waist, defaults.waist_height), maximumSpreadCm: text(waist.maximumSpreadCm, defaults.waist_height.maximumSpreadCm) },
    hba1c: rule(source.hba1c, defaults.hba1c),
    resting_heart_rate: rule(source.resting_heart_rate, defaults.resting_heart_rate),
    body_fat: rule(source.body_fat, defaults.body_fat),
    sleep: rule(source.sleep, defaults.sleep),
  };
}

export function formValuesFromRules(rules: unknown): ScoringFormValues {
  const source = record(rules);
  const evidenceRules = evidenceRulesOf(source.evidenceRules);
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
    evidence: Object.fromEntries(evidenceRows.map((row) => {
      const rule = windowRuleOf(evidenceRules, row);
      return [row, { windowDays: String(rule.windowDays), minimumReadings: String(rule.minimumReadings) }];
    })) as ScoringFormValues["evidence"],
    waistMaximumSpreadCm: evidenceRules.waist_height.maximumSpreadCm,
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
  for (const row of evidenceRows) {
    const label = evidenceRowLabels[row];
    const windowDays = wholeNumber(values.evidence[row].windowDays);
    const minimumReadings = wholeNumber(values.evidence[row].minimumReadings);
    const windowOk = windowDays !== null && windowDays >= minimumWindowDays && windowDays <= maximumWindowDays;
    if (!windowOk) problems.push(`${label} scoring window must be a whole number of days from ${minimumWindowDays} to ${maximumWindowDays}.`);
    if (minimumReadings === null || minimumReadings < 1) problems.push(`${label} minimum readings must be a whole number of at least 1.`);
    else if (row === "sleep" && windowOk && minimumReadings > windowDays) problems.push(`${label} minimum readings cannot be more than its ${windowDays}-day window.`);
  }
  const spread = number(values.waistMaximumSpreadCm);
  if (spread === null || spread.lte(0)) problems.push("Waist maximum spread must be more than 0 cm.");
  return problems;
}

/** The rules to save: the base configuration with the form's settings applied. A marker is active when its weight is above 0. */
export function rulesFromForm(values: ScoringFormValues, base: Record<string, unknown>): Record<string, unknown> {
  const active = activeMarkersOf(values);
  const healthShare = decimal(values.healthShare);
  return {
    ...base,
    weights: Object.fromEntries(formMarkers.map((marker) => [marker, decimal(values.weights[marker]).toString()])),
    activeMarkers: active,
    healthShare: healthShare.toString(),
    improvementShare: new Decimal(100).minus(healthShare).toString(),
    maintenanceCredit: decimal(values.maintenanceCredit).toString(),
    progressMode: values.progressMode,
    progressGap: decimal(values.progressGap).toString(),
    minimumMarkers: Number(values.minimumMarkers.trim()),
    requiredMarkers: values.requiredMarkers.filter((marker) => active.includes(marker)),
    evidenceRules: evidenceRulesFromForm(values),
  };
}

function evidenceRulesFromForm(values: ScoringFormValues): EvidenceRules {
  const rule = (row: EvidenceRow): WindowRule => ({ windowDays: Number(values.evidence[row].windowDays.trim()), minimumReadings: Number(values.evidence[row].minimumReadings.trim()) });
  return {
    vo2: { singleTest: rule("vo2_single_test"), wearable: rule("vo2_wearable") },
    waist_height: { ...rule("waist_height"), maximumSpreadCm: decimal(values.waistMaximumSpreadCm).toString() },
    hba1c: rule("hba1c"),
    resting_heart_rate: rule("resting_heart_rate"),
    body_fat: rule("body_fat"),
    sleep: rule("sleep"),
  };
}
