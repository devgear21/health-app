import { describe, expect, it } from "vitest";
import fixture from "../../fixtures/approved-rules-v1.json";
import { scoreBloodPressure, scoreBodyFat, scoreHba1c, scoreVo2, scoreWaistHeight } from "@/domain/scoring/markers";
import { scoreProgress } from "@/domain/scoring/progress";
import { combineSleepScores, scoreSleepConsistency, scoreSleepDuration } from "@/domain/scoring/sleep";

const scoreOf = (result: ReturnType<typeof scoreVo2>) => result.status === "eligible" ? result.score : null;

describe("approved-rules-v1 independent expected cases", () => {
  for (const testCase of fixture.cases) {
    it(testCase.id, () => {
      const input = testCase.input as unknown as Record<string, string | number>;
      let actual: string | null;
      switch (testCase.kind) {
        case "vo2": actual = scoreOf(scoreVo2(String(input.value), String(input.target))); break;
        case "waist_height": actual = scoreOf(scoreWaistHeight(String(input.waistCm), String(input.heightCm))); break;
        case "hba1c": actual = scoreOf(scoreHba1c(String(input.percent), { withinLabRange: true, reliable: true })); break;
        case "blood_pressure": actual = scoreOf(scoreBloodPressure(String(input.systolic), String(input.diastolic))); break;
        case "body_fat": actual = scoreOf(scoreBodyFat(String(input.percent), { lower: String(input.lower), upper: String(input.upper), outer: String(input.outer) })); break;
        case "sleep_duration": actual = scoreSleepDuration(Number(input.hours)); break;
        case "sleep_combined": actual = combineSleepScores(scoreSleepDuration(Number(input.durationHours)), scoreSleepConsistency(Number(input.jMinutes))); break;
        case "protected_progress": actual = scoreProgress(String(input.baseline), String(input.current), "protected", String(input.gap)); break;
        default: throw new Error(`Unknown fixture case ${(testCase as { kind: string }).kind}`);
      }
      expect(actual).toBe(testCase.expected);
    });
  }
});
