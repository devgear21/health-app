import { describe, expect, it } from "vitest";
import { combineSleepScores, scoreSleepConsistency, scoreSleepDuration } from "@/domain/scoring/sleep";

describe("MKR-09 corrected sleep duration curve", () => {
  it.each([
    [4, "0"], [5, "40"], [5.999, "69.97"], [6, "70"],
    [6.5, "85"], [7, "100"], [9, "100"], [10, "40"], [12, "0"],
  ])("scores %s hours as %s", (hours, expected) => {
    expect(scoreSleepDuration(hours)).toBe(expected);
  });
});

describe("MKR-10 sleep consistency", () => {
  it("scores J=75 minutes as 50 and combines it with 6.5 hours as 76.5", () => {
    const consistency = scoreSleepConsistency(75);
    expect(consistency).toBe("50");
    expect(combineSleepScores(scoreSleepDuration(6.5), consistency)).toBe("76.5");
  });
});
