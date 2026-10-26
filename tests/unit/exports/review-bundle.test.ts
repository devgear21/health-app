import { describe, expect, it } from "vitest";

import { canonicalJson, createReviewManifest, sanitizeCalculationTrace, sha256Canonical } from "@/domain/exports/review-bundle";

describe("independent review bundle", () => {
  it("hashes equivalent objects identically and changes on semantic mutation", () => {
    const left = { season: { id: "s1", state: "ended" }, snapshots: [{ rank: 1, score: "82" }] };
    const right = { snapshots: [{ score: "82", rank: 1 }], season: { state: "ended", id: "s1" } };
    expect(canonicalJson(left)).toBe(canonicalJson(right));
    expect(sha256Canonical(left)).toBe(sha256Canonical(right));
    expect(sha256Canonical({ ...right, snapshots: [{ score: "83", rank: 1 }] })).not.toBe(sha256Canonical(left));
  });

  it("removes embedded evidence while retaining calculation outputs", () => {
    const sanitized = sanitizeCalculationTrace({
      healthScore: "82",
      markers: { vo2: { currentScore: "80", weightedHealth: "16" } },
      evidence: { current: { vo2: { selectedIds: ["measurement-secret"], value: "42" } } },
    });
    expect(sanitized).toEqual({ healthScore: "82", markers: { vo2: { currentScore: "80", weightedHealth: "16" } } });
    expect(JSON.stringify(sanitized)).not.toMatch(/measurement-secret|"42"/);
  });

  it("publishes independently recomputable section counts and content hash", () => {
    const payload = { seasons: [{ id: "s1" }], snapshots: [{ id: "a" }, { id: "b" }], config: { version: "v1" } };
    expect(createReviewManifest(payload)).toEqual({
      algorithm: "sha256",
      canonicalization: "sorted-json-v1",
      contentHash: sha256Canonical(payload),
      sections: { seasons: 1, snapshots: 2 },
    });
  });
});
