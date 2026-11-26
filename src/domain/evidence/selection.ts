import { createHash } from "node:crypto";

export type SelectionManifest = { participantId: string; marker: string; window: "baseline" | "current"; selectedIds: string[]; configVersion: string; referenceVersion: string; profileVersion: string; hash: string };
export type EvidenceCandidate = { id: string; capturedAt: string; submittedAt: string; reviewEligible: boolean; superseded: boolean };
/** Orders evidence by capture instant (not timestamp text, which mis-sorts mixed UTC offsets), then by id. */
export function byCapturedInstant(a: Pick<EvidenceCandidate, "id" | "capturedAt">, b: Pick<EvidenceCandidate, "id" | "capturedAt">): number {
  return Date.parse(a.capturedAt) - Date.parse(b.capturedAt) || a.id.localeCompare(b.id);
}
export function selectEvidenceInWindow<T extends EvidenceCandidate>(candidates: T[], start: string, endExclusive: string): T[] {
  const startMs = Date.parse(start);
  const endMs = Date.parse(endExclusive);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) throw new RangeError("evidence window must contain valid increasing instants");
  return candidates
    .filter((candidate) => {
      const captured = Date.parse(candidate.capturedAt);
      return Number.isFinite(captured) && captured >= startMs && captured < endMs && candidate.reviewEligible && !candidate.superseded;
    })
    .sort(byCapturedInstant);
}
export function buildSelectionManifest(input: Omit<SelectionManifest, "hash">): SelectionManifest {
  const selectedIds = [...input.selectedIds].sort();
  if (!input.participantId || !input.marker || !input.configVersion || !input.referenceVersion || !input.profileVersion) throw new Error("selection lineage fields are required");
  if (!selectedIds.length || new Set(selectedIds).size !== selectedIds.length || selectedIds.some((id) => !id)) throw new Error("selected IDs must be non-empty and unique");
  const canonicalPayload = JSON.stringify([input.participantId, input.marker, input.window, selectedIds, input.configVersion, input.referenceVersion, input.profileVersion]);
  return { ...input, selectedIds, hash: createHash("sha256").update(canonicalPayload).digest("hex") };
}
