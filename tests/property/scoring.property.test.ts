import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { scoreProgress } from "@/domain/scoring/progress";
import { scoreSleepDuration } from "@/domain/scoring/sleep";

describe("SCR-06 score bounds and local monotonicity", () => {
  it("keeps every progress candidate in 0-100 for valid scores", () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, max: 100, noNaN: true }), (baseline, current) => {
      for (const mode of ["protected", "capped", "original"] as const) {
        const score = Number(scoreProgress(String(baseline), String(current), mode, "20"));
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
      }
    }));
  });

  it("is monotonic within the rising six-to-seven-hour sleep segment", () => {
    fc.assert(fc.property(fc.double({ min: 6, max: 7, noNaN: true }), fc.double({ min: 6, max: 7, noNaN: true }), (a, b) => {
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      expect(Number(scoreSleepDuration(low))).toBeLessThanOrEqual(Number(scoreSleepDuration(high)));
    }));
  });
});
