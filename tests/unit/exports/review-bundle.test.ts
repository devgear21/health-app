import { createHash } from "node:crypto";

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

  it("orders keys by UTF-16 code unit so standard sorted-keys tools recompute the same hash", () => {
    const value = { "é": 1, a: { z: true, Z: null }, B: [{ b: "x", A: "y" }], "_": 0, "1": 2 };
    const expected = '{"1":2,"B":[{"A":"y","b":"x"}],"_":0,"a":{"Z":null,"z":true},"é":1}';
    expect(canonicalJson(value)).toBe(expected);
    expect(sha256Canonical(value)).toBe(createHash("sha256").update(expected).digest("hex"));
  });

  it("removes embedded evidence and marker measurement ids while retaining calculation outputs", () => {
    const sanitized = sanitizeCalculationTrace({
      healthScore: "82",
      markers: {
        vo2: {
          currentScore: "80", weightedHealth: "16",
          baselineSelectedIds: ["measurement-base"], currentSelectedIds: ["measurement-secret", "measurement-other"],
        },
      },
      evidence: { current: { vo2: { selectedIds: ["measurement-secret"], value: "42" } } },
    });
    expect(sanitized).toEqual({
      healthScore: "82",
      markers: { vo2: { currentScore: "80", weightedHealth: "16", baselineSelectedCount: 1, currentSelectedCount: 2 } },
    });
    expect(JSON.stringify(sanitized)).not.toMatch(/measurement-|"42"/);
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
