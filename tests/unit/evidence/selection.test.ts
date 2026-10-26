import { describe, expect, it } from "vitest";
import { buildSelectionManifest, selectEvidenceInWindow } from "@/domain/evidence/selection";

describe("SEA-04 immutable selection manifest", () => {
  const input = { participantId: "p1", marker: "vo2", window: "baseline" as const, selectedIds: ["c", "a", "b"], configVersion: "cfg-1", referenceVersion: "ref-1", profileVersion: "profile-1" };
  it("sorts IDs and hashes every frozen lineage component deterministically", () => {
    const first = buildSelectionManifest(input);
    const second = buildSelectionManifest({ ...input, selectedIds: ["b", "c", "a"] });
    expect(first.selectedIds).toEqual(["a", "b", "c"]);
    expect(first.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(second.hash).toBe(first.hash);
    expect(buildSelectionManifest({ ...input, referenceVersion: "ref-2" }).hash).not.toBe(first.hash);
  });
  it("rejects duplicate or empty selected IDs", () => {
    expect(() => buildSelectionManifest({ ...input, selectedIds: [] })).toThrow();
    expect(() => buildSelectionManifest({ ...input, selectedIds: ["a", "a"] })).toThrow();
  });
});

describe("deterministic evidence-window selection", () => {
  it("uses capture time, review state and supersession rather than submission order or best value", () => {
    const selected = selectEvidenceInWindow([
      { id: "late-submit", capturedAt: "2026-01-03T00:00:00Z", submittedAt: "2026-02-01T00:00:00Z", reviewEligible: true, superseded: false },
      { id: "outside", capturedAt: "2026-01-15T00:00:00Z", submittedAt: "2026-01-01T00:00:00Z", reviewEligible: true, superseded: false },
      { id: "superseded", capturedAt: "2026-01-02T00:00:00Z", submittedAt: "2026-01-02T00:00:00Z", reviewEligible: true, superseded: true },
      { id: "not-reviewed", capturedAt: "2026-01-02T00:00:00Z", submittedAt: "2026-01-02T00:00:00Z", reviewEligible: false, superseded: false },
      { id: "early", capturedAt: "2026-01-01T00:00:00Z", submittedAt: "2026-01-20T00:00:00Z", reviewEligible: true, superseded: false },
    ], "2026-01-01T00:00:00Z", "2026-01-10T00:00:00Z");
    expect(selected.map((candidate) => candidate.id)).toEqual(["early", "late-submit"]);
  });
});
