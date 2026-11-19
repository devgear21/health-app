import { describe, expect, it } from "vitest";
import { combineSleepScores, scoreSleepConsistency, scoreSleepDuration } from "@/domain/scoring/sleep";

describe("MKR-09 sleep duration goalposts (7h/4h short side, 9h/12h long side)", () => {
  it.each([
    [3, "0"], [4, "0"], [5.5, "50"], [6, "66.666666666667"],
    [7, "100"], [8, "100"], [9, "100"], [10.5, "50"], [12, "0"], [13, "0"],
  ])("scores %s hours as %s", (hours, expected) => {
    expect(scoreSleepDuration(hours)).toBe(expected);
  });
});

describe("MKR-10 sleep consistency", () => {
  it("scores J=75 minutes as 50 and combines it with 5.5 hours as 45", () => {
    const consistency = scoreSleepConsistency(75);
    expect(consistency).toBe("50");
    expect(combineSleepScores(scoreSleepDuration(5.5), consistency)).toBe("45");
  });
});
