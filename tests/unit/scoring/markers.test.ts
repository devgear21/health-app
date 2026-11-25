import { describe, expect, it } from "vitest";
import { convertHba1cMmolMolToPercent, scoreBodyFat, scoreHba1c, scoreRestingHeartRate, scoreVo2, scoreWaistHeight } from "@/domain/scoring/markers";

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
  it.each([["0.40", "100"], ["0.49", "100"], ["0.595", "50"], ["0.6475", "25"], ["0.70", "0"], ["0.75", "0"]])("scores ratio %s on the straight 0.49-0.70 goalpost line", (ratio, score) => {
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

describe("resting heart rate", () => {
  it.each([["40", "100"], ["60", "100"], ["72", "70"], ["80", "50"], ["100", "0"], ["130", "0"]])("scores %s bpm on the straight 60-100 goalpost line", (bpm, score) => {
    expect(scoreRestingHeartRate(bpm)).toEqual({ status: "eligible", score, flags: [] });
  });
  it("rejects non-positive values", () => expect(() => scoreRestingHeartRate("0")).toThrow());
});

describe("MKR-07 body fat", () => {
  const goalposts = { floor: "11", full: "22", zero: "34" };
  it.each([["11", "100"], ["22", "100"], ["28", "50"], ["29", "41.666666666667"], ["34", "0"], ["40", "0"]])("scores %s on the straight full-to-zero goalpost line", (value, score) => {
    expect(scoreBodyFat(value, goalposts)).toEqual({ status: "eligible", score, flags: [] });
  });
  it("holds the score below the floor", () => expect(scoreBodyFat("10.9", goalposts)).toEqual({ status: "withheld", score: null, reasons: ["body_fat_below_review_floor"] }));
});
