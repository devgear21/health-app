import { describe, expect, it } from "vitest";
import { scoreProgress, selectImprovement } from "@/domain/scoring/progress";

describe("SCR-07 protected progress", () => {
  it.each([
    ["50", "60", "20"],
    ["98", "99", "5"],
    ["100", "100", "0"],
    ["80", "70", "0"],
  ])("scores B=%s C=%s", (baseline, current, expected) => {
    expect(scoreProgress(baseline, current, "protected", "20")).toBe(expected);
  });

  it("uses eligible maintenance as a maximum, never an addition", () => {
    expect(selectImprovement("20", true, "25")).toBe("25");
    expect(selectImprovement("40", true, "25")).toBe("40");
    expect(selectImprovement("0", false, "25")).toBe("0");
  });
});
