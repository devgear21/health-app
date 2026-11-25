import { describe, expect, it } from "vitest";
import { effectiveProvenance, isVerified, scoredMeasurementIds, verifiedMarkers } from "@/domain/evidence/verification";

describe("verified and self-reported evidence", () => {
  it("treats an attached report as report-supported without touching other provenance", () => {
    expect(effectiveProvenance("self_reported", true)).toBe("report_supported");
    expect(effectiveProvenance("self_reported", false)).toBe("self_reported");
    expect(effectiveProvenance("verified_import", false)).toBe("verified_import");
  });

  it("counts report-supported and imported readings as verified", () => {
    expect(isVerified("report_supported")).toBe(true);
    expect(isVerified("verified_import")).toBe(true);
    expect(isVerified("self_reported")).toBe(false);
  });

  const trace = { markers: { vo2: { currentSelectedIds: ["v1", "v2"] }, hba1c: { currentSelectedIds: ["h1"] }, sleep: { currentSelectedIds: ["s1"] } } };

  it("verifies a marker only when every reading behind its current score is verified", () => {
    expect(verifiedMarkers(trace, new Set(["v1", "h1"]))).toEqual({ verified: ["hba1c"], scored: 3 });
    expect(verifiedMarkers(trace, new Set(["v1", "v2", "h1", "s1"])).verified).toHaveLength(3);
  });

  it("lists the readings behind the scores and copes with traces that have no markers", () => {
    expect(scoredMeasurementIds(trace)).toEqual(["v1", "v2", "h1", "s1"]);
    expect(scoredMeasurementIds({ status: "provisional" })).toEqual([]);
    expect(verifiedMarkers(null, new Set())).toEqual({ verified: [], scored: 0 });
  });
});
