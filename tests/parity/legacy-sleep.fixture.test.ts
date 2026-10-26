import { describe, expect, it } from "vitest";
import { scoreSleepDuration } from "@/domain/scoring/sleep";

describe("legacy-workbook-v1 explicit discrepancy", () => {
  it("documents that the corrected rule intentionally differs from the workbook at six hours", () => {
    const legacyWorkbookAtSixHours = "100";
    expect(scoreSleepDuration(6)).toBe("70");
    expect(scoreSleepDuration(6)).not.toBe(legacyWorkbookAtSixHours);
  });
});
