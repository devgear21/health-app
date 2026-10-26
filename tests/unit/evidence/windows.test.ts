import { describe, expect, it } from "vitest";
import { classifyHba1cTiming, validateNonOverlappingWindows } from "@/domain/evidence/windows";

describe("evidence window policy", () => {
  it("accepts adjacent windows and rejects overlap", () => {
    const baseline = { start: "2026-01-01T00:00:00Z", endExclusive: "2026-01-15T00:00:00Z" };
    expect(validateNonOverlappingWindows(baseline, { start: "2026-01-15T00:00:00Z", endExclusive: "2026-01-29T00:00:00Z" })).toEqual({ valid: true });
    expect(validateNonOverlappingWindows(baseline, { start: "2026-01-14T00:00:00Z", endExclusive: "2026-01-28T00:00:00Z" })).toEqual({ valid: false, reason: "evidence_windows_overlap" });
  });
  it("uses configured HbA1c timing tolerance without inventing a clinical default", () => {
    const window = { start: "2026-01-01T00:00:00Z", endExclusive: "2026-01-15T00:00:00Z" };
    expect(classifyHba1cTiming("2026-01-10", window, 0)).toEqual({ eligible: true });
    expect(classifyHba1cTiming("2026-01-16", window, 2)).toEqual({ eligible: true });
    expect(classifyHba1cTiming("2026-01-20", window, 2)).toEqual({ eligible: false, reason: "hba1c_outside_configured_timing" });
  });
});
