import { describe, expect, it } from "vitest";
import fixture from "../../fixtures/legacy-workbook-v1.json";
import { scoreBloodPressure, scoreBodyFat, scoreHba1c, scoreVo2, scoreWaistHeight } from "@/domain/scoring/markers";
import { combineSleepScores, scoreSleepConsistency, scoreSleepDuration } from "@/domain/scoring/sleep";

type Cell = { cell: string; formula: string | null; value: unknown };
const scoreInputs = new Map((fixture.sheets["Score Inputs"] as Cell[]).map((item) => [item.cell, item]));
const value = (cell: string): unknown => scoreInputs.get(cell)?.value;
const numericScore = (result: ReturnType<typeof scoreVo2>) => result.status === "eligible" ? Number(result.score) : NaN;
const closeToWorkbook = (actual: number, cell: string) => expect(actual).toBeCloseTo(Number(value(cell)), 8);

describe("legacy-workbook-v1 P001 cell-provenance parity", () => {
  it("matches the five non-discrepant baseline marker cells", () => {
    closeToWorkbook(numericScore(scoreVo2(String(value("J8")), "51.1")), "R8");
    closeToWorkbook(numericScore(scoreWaistHeight(String(value("J9")), String(value("G9")))), "R9");
    closeToWorkbook(numericScore(scoreHba1c(String(value("J10")), { withinLabRange: true, reliable: true })), "R10");
    closeToWorkbook(numericScore(scoreBloodPressure(String(value("J11")), String(value("K11")))), "R11");
    closeToWorkbook(numericScore(scoreBodyFat(String(value("J12")), { lower: "8", upper: "20", outer: "25" })), "R12");
  });

  it("matches the workbook sleep result where the input is below the intentional six-hour discrepancy", () => {
    const duration = scoreSleepDuration(Number(value("J13")));
    const consistency = scoreSleepConsistency(Number(value("K13")));
    closeToWorkbook(Number(combineSleepScores(duration, consistency)), "R13");
    expect(scoreInputs.get("R13")?.formula).toContain("J13<6");
  });
});
