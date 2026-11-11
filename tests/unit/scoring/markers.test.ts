import { describe, expect, it } from "vitest";
import { convertHba1cMmolMolToPercent, scoreBloodPressure, scoreBodyFat, scoreHba1c, scoreVo2, scoreWaistHeight } from "@/domain/scoring/markers";

describe("MKR-01 VO2 max", () => {
  it("scores against a frozen target and caps at 100", () => {
    expect(scoreVo2("24.15", "48.3")).toEqual({ status: "eligible", score: "50", flags: [] });
    expect(scoreVo2("60", "48.3")).toEqual({ status: "eligible", score: "100", flags: [] });
  });
  it("rejects negative values and non-positive targets", () => {
    expect(() => scoreVo2("-1", "48.3")).toThrow();
    expect(() => scoreVo2("20", "0")).toThrow();
  });
});

describe("MKR-02 waist-to-height", () => {
  it.each([["0.40", "100"], ["0.49", "100"], ["0.545", "75"], ["0.60", "50"], ["0.65", "25"], ["0.70", "0"]])("scores ratio %s", (ratio, score) => {
    expect(scoreWaistHeight(ratio, "1")).toEqual({ status: "eligible", score, flags: [] });
  });
  it("withholds below 0.40 for review", () => {
    expect(scoreWaistHeight("39", "100")).toEqual({ status: "withheld", score: null, reasons: ["waist_ratio_below_review_floor"] });
  });
});

describe("MKR-03 and MKR-04 HbA1c", () => {
  it("converts mmol/mol without discarding precision", () => expect(convertHba1cMmolMolToPercent("42")).toBe("5.99416"));
  it.each([["5.6", "100"], ["6.0", "80"], ["6.4", "60"], ["6.45", "57.5"]])("scores %s percent", (value, score) => {
    expect(scoreHba1c(value, { withinLabRange: true, reliable: true })).toEqual({ status: "eligible", score, flags: [] });
  });
  it.each([
    ["6.5", { withinLabRange: true, reliable: true }, "hba1c_interpretation_needed"],
    ["5.4", { withinLabRange: false, reliable: true }, "hba1c_outside_lab_range"],
    ["5.4", { withinLabRange: true, knownDiabetes: true, reliable: true }, "hba1c_known_diabetes"],
    ["5.4", { withinLabRange: true, pregnant: true, reliable: true }, "hba1c_pregnancy"],
    ["5.4", { withinLabRange: true, reliable: false }, "hba1c_reliability_uncertain"],
  ] as const)("withholds %s when context is excluded", (value, context, reason) => {
    expect(scoreHba1c(value, context)).toEqual({ status: "withheld", score: null, reasons: [reason] });
  });
});

describe("MKR-05 and MKR-06 blood pressure", () => {
  it("uses the lower component score", () => expect(scoreBloodPressure("135", "85")).toEqual({ status: "eligible", score: "62.5", flags: [] }));
  it("withholds low components for context", () => {
    expect(scoreBloodPressure("89", "75")).toEqual({ status: "withheld", score: null, reasons: ["blood_pressure_low_context_required"] });
    expect(scoreBloodPressure("115", "59")).toEqual({ status: "withheld", score: null, reasons: ["blood_pressure_low_context_required"] });
  });
});

describe("MKR-07 body fat", () => {
  const anchors = { lower: "8", upper: "20", outer: "25" };
  it.each([["8", "100"], ["20", "100"], ["22.5", "75"], ["25", "50"], ["30", "25"], ["35", "0"]])("scores %s", (value, score) => {
    expect(scoreBodyFat(value, anchors)).toEqual({ status: "eligible", score, flags: [] });
  });
  it("withholds below the configured lower anchor", () => expect(scoreBodyFat("7.9", anchors).status).toBe("withheld"));
});
