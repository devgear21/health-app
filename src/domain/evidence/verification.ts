import type { MarkerKey } from "@/domain/policies/config";

export type Provenance = "self_reported" | "report_supported" | "verified_import";

/**
 * A measurement's provenance as shown to participants. A self-reported measurement with an available
 * laboratory or medical report attached counts as report-supported; the stored measurement is never changed.
 */
export function effectiveProvenance(stored: Provenance, hasAvailableReport: boolean): Provenance {
  return stored === "self_reported" && hasAvailableReport ? "report_supported" : stored;
}

export function isVerified(provenance: Provenance): boolean {
  return provenance !== "self_reported";
}

/**
 * Which scored markers are verified: every reading behind the marker's current score is verified.
 * Reads the snapshot trace defensively because snapshots are stored as JSON.
 */
export function verifiedMarkers(trace: unknown, verifiedMeasurementIds: ReadonlySet<string>): { verified: MarkerKey[]; scored: number } {
  const markers = trace && typeof trace === "object" && !Array.isArray(trace) ? (trace as { markers?: unknown }).markers : undefined;
  if (!markers || typeof markers !== "object" || Array.isArray(markers)) return { verified: [], scored: 0 };
  const verified: MarkerKey[] = [];
  let scored = 0;
  for (const [marker, entry] of Object.entries(markers as Record<string, unknown>)) {
    const ids = entry && typeof entry === "object" ? (entry as { currentSelectedIds?: unknown }).currentSelectedIds : undefined;
    if (!Array.isArray(ids)) continue;
    scored += 1;
    if (ids.length && ids.every((id) => typeof id === "string" && verifiedMeasurementIds.has(id))) verified.push(marker as MarkerKey);
  }
  return { verified, scored };
}

/** The measurement ids behind every scored marker's current score in a snapshot trace. */
export function scoredMeasurementIds(trace: unknown): string[] {
  const markers = trace && typeof trace === "object" && !Array.isArray(trace) ? (trace as { markers?: unknown }).markers : undefined;
  if (!markers || typeof markers !== "object" || Array.isArray(markers)) return [];
  return Object.values(markers as Record<string, unknown>).flatMap((entry) => {
    const ids = entry && typeof entry === "object" ? (entry as { currentSelectedIds?: unknown }).currentSelectedIds : undefined;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  });
}
