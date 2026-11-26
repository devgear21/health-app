import { createHash } from "node:crypto";

import type { MarkerTrace } from "@/domain/scoring/engine";

// "sorted-json-v1": object keys ordered by UTF-16 code unit (plain `<`), never localeCompare, so the hash is
// locale-independent and matches standard sorted-keys tools.
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function sha256Canonical(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Each marker's selected-measurement ids become counts, so the reviewer still sees how many readings were used.
// Typed against every `*SelectedIds` field of MarkerTrace, so a new id field fails to compile until it is mapped here.
const SELECTED_ID_FIELDS = {
  baselineSelectedIds: "baselineSelectedCount",
  currentSelectedIds: "currentSelectedCount",
} as const satisfies Record<Extract<keyof MarkerTrace, `${string}SelectedIds`>, string>;

function sanitizeMarker(marker: unknown): unknown {
  if (!isRecord(marker)) return marker;
  const safe = { ...marker };
  for (const [idField, countField] of Object.entries(SELECTED_ID_FIELDS)) {
    if (!(idField in safe)) continue;
    const ids = safe[idField];
    delete safe[idField];
    if (Array.isArray(ids)) safe[countField] = ids.length;
  }
  return safe;
}

// Removes the measurement ids a score trace carries, for the independent-review export: drops the top-level
// `evidence` and replaces each marker's selected-id lists with counts. Everything needed to recompute scores stays.
export function sanitizeCalculationTrace(trace: unknown): unknown {
  if (!isRecord(trace)) return trace;
  const safe = { ...trace };
  delete safe.evidence;
  if (isRecord(safe.markers)) {
    safe.markers = Object.fromEntries(Object.entries(safe.markers).map(([key, marker]) => [key, sanitizeMarker(marker)]));
  }
  return safe;
}

export function createReviewManifest(payload: Record<string, unknown>) {
  const sections = Object.fromEntries(Object.entries(payload)
    .filter(([, value]) => Array.isArray(value))
    .map(([key, value]) => [key, (value as unknown[]).length]));
  return {
    algorithm: "sha256" as const,
    canonicalization: "sorted-json-v1" as const,
    contentHash: sha256Canonical(payload),
    sections,
  };
}
