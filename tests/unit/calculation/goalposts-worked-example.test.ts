import { describe, expect, it } from "vitest";

import { calculateParticipant, type CalculationMeasurement } from "@/domain/calculation/participant";
import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { scoreParticipant, type MarkerEvidence } from "@/domain/scoring/engine";

// Worked example from req-docs/Scoring_Methods_Comparison.pdf (18 November 2026), Method 1: Tom, a 58-year-old man.
const tom = { profileVersion: "profile-v1", ageBand: "50-59", referenceCategory: "Male" as const, verifiedHeightCm: "175", heightVersion: "height-v1", referenceVersion: "ref-v1" };
const evidencePolicy = { sleepMode: "duration-only" as const, waistMaximumDifferenceCm: "1", bodyFatMinimumCount: 3, hba1cTimingToleranceDays: 2 };
const windows = { baselineWindow: { start: "2027-01-01T00:00:00Z", endExclusive: "2027-01-15T00:00:00Z" }, currentWindow: { start: "2027-03-01T00:00:00Z", endExclusive: "2027-03-15T00:00:00Z" } };
const noWeights: Record<MarkerKey, string> = { vo2: "0", waist_height: "0", hba1c: "0", resting_heart_rate: "0", body_fat: "0", sleep: "0" };

function only(marker: MarkerKey): ScoringConfig {
  return { version: "goalposts-v1", state: "frozen", activation: "simulation_only", approvalsComplete: false, weights: { ...noWeights, [marker]: "100" }, activeMarkers: [marker], healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25" };
}

function reading(id: string, marker: string, capturedAt: string, normalizedPayload: Record<string, unknown>, rest: Partial<CalculationMeasurement> = {}): CalculationMeasurement {
  return { id, marker, capturedAt, submittedAt: capturedAt, normalizedPayload, originalPayload: {}, normalizedUnit: "", method: "", reviewEligible: true, superseded: false, ...rest };
}

function currentScore(marker: MarkerKey, measurements: CalculationMeasurement[]): number {
  const result = calculateParticipant({ participantId: "tom", config: only(marker), referenceVersion: "ref-v1", profile: tom, evidencePolicy, healthyBands: {}, measurements, ...windows });
  expect(result.current[marker]?.eligibility).toBe("eligible");
  return Number(result.current[marker]!.score);
}

describe("goalpost worked example (Tom)", () => {
  it("scores waist 101 cm at 175 cm tall as 58.5", () => {
    const waist = [reading("w1", "waist_circumference", "2027-03-02T08:00:00Z", { value: "101" }, { method: "Tape measure (standard protocol)" }), reading("w2", "waist_circumference", "2027-03-02T08:05:00Z", { value: "101" }, { method: "Tape measure (standard protocol)" })];
    expect(currentScore("waist_height", waist)).toBeCloseTo(58.5, 1);
  });

  it("scores a 72 bpm watch 30-day figure as 70", () => {
    expect(currentScore("resting_heart_rate", [reading("r1", "resting_heart_rate", "2027-03-02T08:00:00Z", { value: "72" }, { method: "Wearable 30-day average" })])).toBe(70);
  });

  it("scores HbA1c 6.1% as 75", () => {
    const labContext = { withinLabRange: true, reliable: true, knownDiabetes: false, pregnant: false };
    expect(currentScore("hba1c", [reading("h1", "hba1c", "2027-03-03T08:00:00Z", { value: "6.1" }, { method: "Laboratory test", originalPayload: { labContext } })])).toBe(75);
  });

  it("scores 29% DEXA body fat for a man in his fifties as 41.7", () => {
    const scans = ["2027-03-02", "2027-03-05", "2027-03-08"].map((date, index) => reading(`b${index}`, "body_fat", `${date}T07:00:00Z`, { value: "29" }, { method: "DEXA", deviceModel: "dexa-1", originalPayload: { conditionKey: "morning_fasted" } }));
    expect(currentScore("body_fat", scans)).toBeCloseTo(41.67, 2);
  });

  it("scores 14 nights averaging 6.2 hours as 73.3", () => {
    const nights = Array.from({ length: 14 }, (_, night) => reading(`s${night}`, "sleep", `2027-03-${String(night + 1).padStart(2, "0")}T07:00:00Z`, { durationHours: night % 2 ? "6.8" : "5.6" }, { method: "Wearable" }));
    expect(currentScore("sleep", nights)).toBeCloseTo(73.33, 2);
  });

  it("weights Tom's six marker scores into a Current Health Score of 71.4", () => {
    const pdfScores: Record<MarkerKey, string> = { vo2: "90.63", waist_height: "58.5", resting_heart_rate: "70", hba1c: "75", body_fat: "41.67", sleep: "73.33" };
    const evidence = Object.fromEntries(Object.entries(pdfScores).map(([marker, score]) => [marker, { selectedIds: [marker], score, eligibility: "eligible", comparable: true, maintenanceEligible: false, reasons: [] } satisfies MarkerEvidence]));
    const config: ScoringConfig = { ...only("vo2"), weights: { vo2: "25", waist_height: "20", resting_heart_rate: "15", hba1c: "20", body_fat: "10", sleep: "10" }, activeMarkers: ["vo2", "waist_height", "resting_heart_rate", "hba1c", "body_fat", "sleep"] };
    const trace = scoreParticipant({ config, baseline: evidence, current: evidence });
    expect(Number(trace.healthScore).toFixed(1)).toBe("71.4");
  });
});

describe("resting heart rate evidence", () => {
  const score = (measurements: CalculationMeasurement[]) => calculateParticipant({ participantId: "p", config: only("resting_heart_rate"), referenceVersion: "ref-v1", profile: tom, evidencePolicy, healthyBands: {}, measurements, ...windows }).current.resting_heart_rate!;
  const manual = (id: string, date: string, bpm: string) => reading(id, "resting_heart_rate", `${date}T06:30:00Z`, { value: bpm }, { method: "Manual pulse on waking" });

  it("takes the median of three manual readings on different mornings", () => {
    expect(score([manual("m1", "2027-03-02", "70"), manual("m2", "2027-03-03", "80"), manual("m3", "2027-03-04", "74")])).toMatchObject({ eligibility: "eligible", score: "65", reading: "74" });
  });

  it("counts each morning once, so one morning with many readings cannot outvote the others", () => {
    const busyMorning = ["06:30", "06:31", "06:32", "06:33", "06:34"].map((time, index) => reading(`d1-${index}`, "resting_heart_rate", `2027-03-02T${time}:00Z`, { value: "90" }, { method: "Manual pulse on waking" }));
    expect(score([...busyMorning, manual("d2", "2027-03-03", "60"), manual("d3", "2027-03-04", "60")])).toMatchObject({ eligibility: "eligible", score: "100", reading: "60", selectedIds: ["d1-0", "d2", "d3"] });
  });

  it("stays provisional with fewer than three different mornings of manual readings", () => {
    expect(score([manual("m1", "2027-03-02", "70"), manual("m2", "2027-03-02", "71"), manual("m3", "2027-03-03", "74")])).toMatchObject({ eligibility: "provisional", reasons: ["resting_heart_rate_minimum_three_mornings"] });
  });

  it("uses the latest wearable 30-day figure over manual readings", () => {
    const wearable = (id: string, date: string, bpm: string) => reading(id, "resting_heart_rate", `${date}T09:00:00Z`, { value: bpm }, { method: "Wearable 30-day average" });
    expect(score([manual("m1", "2027-03-02", "90"), wearable("w1", "2027-03-03", "68"), wearable("w2", "2027-03-05", "64")])).toMatchObject({ eligibility: "eligible", score: "90", reading: "64", selectedIds: ["w2"] });
  });
});
