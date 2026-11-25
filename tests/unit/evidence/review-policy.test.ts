import { describe, expect, it } from "vitest";

import { changeFlags, countsTowardScore, reviewState } from "@/domain/evidence/review-policy";

describe("review by exception", () => {
  it("counts an unflagged reading with no reviewer decision", () => {
    expect(countsTowardScore({ latestDecision: null, flags: [] })).toBe(true);
  });

  it("holds a flagged reading until a reviewer accepts it", () => {
    expect(countsTowardScore({ latestDecision: null, flags: ["large_change_from_previous"] })).toBe(false);
    expect(countsTowardScore({ latestDecision: "eligible", flags: ["large_change_from_previous"] })).toBe(true);
  });

  it("lets a reviewer reject any reading afterwards", () => {
    for (const decision of ["rejected", "not_comparable", "outside_scope"]) {
      expect(countsTowardScore({ latestDecision: decision, flags: [] })).toBe(false);
    }
  });

  it("labels each reading's state for participants and reviewers", () => {
    expect(reviewState({ latestDecision: null, flags: [] })).toBe("counted");
    expect(reviewState({ latestDecision: null, flags: ["value_outside_plausible_range"] })).toBe("needs_review");
    expect(reviewState({ latestDecision: "rejected", flags: [] })).toBe("rejected");
    expect(reviewState({ latestDecision: "eligible", flags: ["value_outside_plausible_range"] })).toBe("eligible");
  });
});

describe("large change from the previous reading", () => {
  it("flags jumps beyond each marker's threshold, in either direction", () => {
    expect(changeFlags("vo2_max", { value: "38" }, { value: "49" })).toEqual(["large_change_from_previous"]);
    expect(changeFlags("vo2_max", { value: "38" }, { value: "47.5" })).toEqual([]);
    expect(changeFlags("waist_circumference", { value: "95" }, { value: "86" })).toEqual(["large_change_from_previous"]);
    expect(changeFlags("hba1c", { value: "5.4" }, { value: "6.6" })).toEqual(["large_change_from_previous"]);
    expect(changeFlags("body_fat", { value: "30" }, { value: "23" })).toEqual(["large_change_from_previous"]);
    expect(changeFlags("resting_heart_rate", { value: "62" }, { value: "83" })).toEqual(["large_change_from_previous"]);
    expect(changeFlags("resting_heart_rate", { value: "62" }, { value: "41" })).toEqual(["large_change_from_previous"]);
    expect(changeFlags("resting_heart_rate", { value: "62" }, { value: "80" })).toEqual([]);
  });

  it("never flags sleep, which varies night to night, or a first reading", () => {
    expect(changeFlags("sleep", { durationHours: "5" }, { durationHours: "10" })).toEqual([]);
    expect(changeFlags("vo2_max", null, { value: "60" })).toEqual([]);
  });
});
