import type { MarkerKey } from "./config";

/** The order markers are listed in everywhere: forms, boards, home, progress and graphs. */
export const markerOrder: readonly MarkerKey[] = ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"];

/** A marker's name as a label or heading, e.g. "Waist-to-height". */
export const markerLabels: Record<MarkerKey, string> = { vo2: "VO₂ max", waist_height: "Waist-to-height", hba1c: "HbA1c", resting_heart_rate: "Resting heart rate", body_fat: "Body fat", sleep: "Sleep" };

/** A marker's graph title: the waist graph plots waist in cm, not the waist-to-height ratio, so it is just "Waist". */
export const graphLabels: Record<MarkerKey, string> = { ...markerLabels, waist_height: "Waist" };

/** A marker's name inside a sentence, e.g. "Your waist-to-height reading". */
export const markerNamesInText: Record<MarkerKey, string> = { vo2: "VO₂ max", waist_height: "waist-to-height", hba1c: "HbA1c", resting_heart_rate: "resting heart rate", body_fat: "body fat", sleep: "sleep" };

/** The stored measurement kind each scored marker is calculated from. */
export const sourceMarkers: Record<MarkerKey, string> = { vo2: "vo2_max", waist_height: "waist_circumference", hba1c: "hba1c", resting_heart_rate: "resting_heart_rate", body_fat: "body_fat", sleep: "sleep" };

/** The scored marker a stored measurement kind feeds, e.g. "vo2_max" → "vo2"; null for kinds that are shown but not scored. */
export function scoredMarkerFor(source: string): MarkerKey | null {
  return markerOrder.find((marker) => sourceMarkers[marker] === source) ?? null;
}

/** A stored measurement kind as a person reads it, e.g. "vo2_max" → "VO₂ max", "waist_circumference" → "Waist". */
export function readingKindLabel(source: string): string {
  const marker = scoredMarkerFor(source);
  if (marker) return graphLabels[marker];
  if (source === "body_weight") return "Weight";
  const words = source.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Where to log a new reading of a scored marker. */
export const logReadingHref = (marker: MarkerKey) => `/measurements/new?marker=${sourceMarkers[marker]}`;

export const isMarkerKey =(value: unknown): value is MarkerKey => typeof value === "string" && (markerOrder as readonly string[]).includes(value);
