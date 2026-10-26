import { describe, expect, it } from "vitest";
import { classifyComparability, type ComparisonContext } from "@/domain/evidence/comparability";

const baseline: ComparisonContext = { normalizedUnit: "cm", method: "tape-midpoint", deviceModel: "tape-a", profileVersion: "profile-v1", heightVersion: "height-v1", referenceVersion: "ref-v1" };

describe("SCR-13 correction and context changes cannot create improvement", () => {
  it("accepts identical frozen comparison context", () => expect(classifyComparability(baseline, { ...baseline })).toEqual({ comparable: true, reasons: [] }));
  it.each([
    ["method", { method: "tape-iliac" }, "method_changed"],
    ["device", { deviceModel: "tape-b" }, "device_changed"],
    ["profile", { profileVersion: "profile-v2" }, "profile_version_changed"],
    ["height", { heightVersion: "height-v2", correctionLineage: "correction-1" }, "height_version_changed"],
    ["reference", { referenceVersion: "ref-v2" }, "reference_version_changed"],
    ["correction", { correctionLineage: "correction-1" }, "correction_lineage_changed"],
  ] as const)("withholds improvement when %s changes", (_label, change, reason) => {
    const result = classifyComparability(baseline, { ...baseline, ...change });
    expect(result.comparable).toBe(false);
    if (!result.comparable) expect(result.reasons).toContain(reason);
  });
  it("does not treat original-unit conversion as a change when normalized units and context match", () => {
    expect(classifyComparability(baseline, { ...baseline, normalizedUnit: "cm" }).comparable).toBe(true);
  });
});
