import { describe, expect, it } from "vitest";

import { calculateParticipant, type CalculationMeasurement } from "@/domain/calculation/participant";
import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";

const profile = { profileVersion: "profile-v1", ageBand: "20-29", referenceCategory: "Male" as const, verifiedHeightCm: "180", heightVersion: "height-v1", referenceVersion: "synthetic-ref-v1" };
const evidencePolicy = { sleepMode: "duration-only" as const };
const evidenceRules = defaultEvidenceRules();
const windows = { evidenceRules, baselineWindow: { start: "2027-01-01T00:00:00Z", endExclusive: "2027-01-15T00:00:00Z" }, asOf: "2027-03-14" };

function config(marker: MarkerKey): ScoringConfig {
  return {
    version: "simulation-v1", state: "frozen", activation: "simulation_only", approvalsComplete: false,
    weights: { vo2: "0", waist_height: "0", hba1c: "0", resting_heart_rate: "0", body_fat: "0", sleep: "0", [marker]: "100" },
    activeMarkers: [marker], healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
  };
}

function reading(overrides: Partial<CalculationMeasurement> & Pick<CalculationMeasurement, "id" | "marker" | "capturedAt" | "normalizedPayload">): CalculationMeasurement {
  return {
    submittedAt: overrides.capturedAt, originalPayload: {}, normalizedUnit: "ml/kg/min", method: "cpet", deviceModel: "lab-a",
    reviewEligible: true, superseded: false, ...overrides,
  };
}

describe("participant evidence calculation", () => {
  it("reduces reviewed evidence in fixed windows and feeds the scoring trace", () => {
    const measurements = [
      reading({ id: "b1", marker: "vo2_max", capturedAt: "2027-01-02T08:00:00Z", normalizedPayload: { value: "39" } }),
      reading({ id: "b2", marker: "vo2_max", capturedAt: "2027-01-06T08:00:00Z", normalizedPayload: { value: "40" } }),
      reading({ id: "b3", marker: "vo2_max", capturedAt: "2027-01-10T08:00:00Z", normalizedPayload: { value: "41" } }),
      reading({ id: "c1", marker: "vo2_max", capturedAt: "2027-03-02T08:00:00Z", normalizedPayload: { value: "44" } }),
      reading({ id: "c2", marker: "vo2_max", capturedAt: "2027-03-06T08:00:00Z", normalizedPayload: { value: "45" } }),
      reading({ id: "c3", marker: "vo2_max", capturedAt: "2027-03-10T08:00:00Z", normalizedPayload: { value: "46" } }),
      reading({ id: "ignored", marker: "vo2_max", capturedAt: "2027-03-11T08:00:00Z", normalizedPayload: { value: "99" }, reviewEligible: false }),
    ];
    const result = calculateParticipant({ participantId: "p1", config: config("vo2"), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy, healthyBands: { vo2: { minimum: "70" } }, measurements, ...windows });
    expect(result.trace.status).toBe("eligible");
    expect(result.trace.markers.vo2).toMatchObject({ baselineSelectedIds: ["b1", "b2", "b3"], currentSelectedIds: ["c1", "c2", "c3"], maintenanceEligible: true });
    expect(result.trace.overallScore).not.toBeNull();
  });

  it("records the combined reading behind each window's score for display", () => {
    const vo2 = [["b1", "2027-01-02", "39"], ["b2", "2027-01-06", "40"], ["b3", "2027-01-10", "42"], ["c1", "2027-03-02", "44"], ["c2", "2027-03-06", "45"], ["c3", "2027-03-10", "46"]]
      .map(([id, date, value]) => reading({ id: id!, marker: "vo2_max", capturedAt: `${date}T08:00:00Z`, normalizedPayload: { value } }));
    const result = calculateParticipant({ participantId: "p1", config: config("vo2"), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy, healthyBands: {}, measurements: vo2, ...windows });
    expect(result.baseline.vo2?.reading).toBe("40");
    expect(result.current.vo2?.reading).toBe("45");

    const waist = [["w1", "2027-03-02T08:00:00Z", "90"], ["w2", "2027-03-02T08:05:00Z", "90"]]
      .map(([id, capturedAt, value]) => reading({ id: id!, marker: "waist_circumference", capturedAt: capturedAt!, normalizedPayload: { value }, method: "who-midpoint" }));
    expect(calculateParticipant({ participantId: "p1", config: config("waist_height"), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy, healthyBands: {}, measurements: waist, ...windows }).current.waist_height?.reading).toBe("0.5");

    const sleep = Array.from({ length: 10 }, (_, day) => reading({ id: `s${day}`, marker: "sleep", capturedAt: `2027-03-${String(day + 2).padStart(2, "0")}T07:00:00Z`, normalizedPayload: { durationHours: day % 2 ? "8" : "7" }, method: "wearable" }));
    expect(calculateParticipant({ participantId: "p1", config: config("sleep"), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy, healthyBands: {}, measurements: sleep, ...windows }).current.sleep?.reading).toBe("7.5");
  });

  it("keeps HbA1c provisional when interpretation context was not captured", () => {
    const measurements = [
      reading({ id: "hb", marker: "hba1c", capturedAt: "2027-01-03T08:00:00Z", normalizedPayload: { value: "5.4" }, normalizedUnit: "%", method: "lab" }),
      reading({ id: "hc", marker: "hba1c", capturedAt: "2027-03-03T08:00:00Z", normalizedPayload: { value: "5.3" }, normalizedUnit: "%", method: "lab" }),
    ];
    const result = calculateParticipant({ participantId: "p1", config: config("hba1c"), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy, healthyBands: { hba1c: { minimum: "80" } }, measurements, ...windows });
    expect(result.trace).toMatchObject({ status: "provisional", healthScore: null, reasons: ["hba1c:hba1c_context_missing"] });
  });

  it("does not select rejected or superseded readings", () => {
    const measurements = [
      reading({ id: "rejected", marker: "vo2_max", capturedAt: "2027-01-02T08:00:00Z", normalizedPayload: { value: "40" }, reviewEligible: false }),
      reading({ id: "superseded", marker: "vo2_max", capturedAt: "2027-01-03T08:00:00Z", normalizedPayload: { value: "41" }, superseded: true }),
    ];
    const result = calculateParticipant({ participantId: "p1", config: config("vo2"), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy, healthyBands: { vo2: { minimum: "70" } }, measurements, ...windows });
    expect(result.trace.reasons).toContain("vo2:vo2_evidence_missing");
  });

  it("scores none of a participant's evidence once they have withdrawn health-data consent", () => {
    const measurements = ["2027-01-02", "2027-01-06", "2027-01-10", "2027-03-02", "2027-03-06", "2027-03-10"].map((date, index) =>
      reading({ id: `r${index}`, marker: "vo2_max", capturedAt: `${date}T08:00:00Z`, normalizedPayload: { value: "40" } }));
    const result = calculateParticipant({ participantId: "p1", config: config("vo2"), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy, healthyBands: { vo2: { minimum: "70" } }, measurements, healthDataWithdrawn: true, ...windows });
    expect(result.trace).toMatchObject({ status: "provisional", reasons: ["health_data_consent_withdrawn"], healthScore: null, overallScore: null });
    expect(result.baseline).toEqual({});
    expect(result.current).toEqual({});
  });
});

describe("rolling scoring windows", () => {
  const vo2 = (id: string, date: string, value: string, method = "Wearable estimate") => reading({ id, marker: "vo2_max", capturedAt: `${date}T08:00:00Z`, normalizedPayload: { value }, method, deviceModel: "watch-a" });
  const baselineVo2 = [vo2("b1", "2027-01-02", "40"), vo2("b2", "2027-01-06", "40"), vo2("b3", "2027-01-10", "40")];
  const run = (measurements: CalculationMeasurement[], asOf: string, overrides: Partial<Parameters<typeof calculateParticipant>[0]> = {}) =>
    calculateParticipant({ participantId: "p1", config: config("vo2"), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy, healthyBands: {}, measurements, ...windows, asOf, ...overrides });

  it("scores each marker from the evidence inside its window ending at the as-of date", () => {
    const measurements = [...baselineVo2, vo2("c1", "2027-02-01", "44"), vo2("c2", "2027-02-20", "45"), vo2("c3", "2027-02-24", "46"), vo2("c4", "2027-02-28", "47")];
    expect(run(measurements, "2027-03-01").current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["c2", "c3", "c4"], reading: "46" });
  });

  const labContext = { withinLabRange: true, reliable: true, knownDiabetes: false, pregnant: false };
  const hba1c = (id: string, date: string, value: string) => reading({ id, marker: "hba1c", capturedAt: `${date}T08:00:00Z`, normalizedPayload: { value }, normalizedUnit: "%", method: "Laboratory test", deviceModel: undefined, originalPayload: { labContext } });
  const runHba1c = (measurements: CalculationMeasurement[], asOf: string, overrides: Partial<Parameters<typeof calculateParticipant>[0]> = {}) =>
    run(measurements, asOf, { config: config("hba1c"), healthyBands: { hba1c: { minimum: "70" } }, ...overrides });

  it("keeps counting an HbA1c result for 90 days and reports the day it expires", () => {
    const result = runHba1c([hba1c("base", "2027-01-05", "5.2"), hba1c("mid", "2027-01-20", "5.3")], "2027-04-19");
    expect(result.current.hba1c).toMatchObject({ eligibility: "eligible", selectedIds: ["mid"], expiresOn: "2027-04-20", expiryWindowDays: 90 });
  });

  it("makes a marker provisional with an expired reason once its only evidence leaves the window", () => {
    const result = runHba1c([hba1c("base", "2027-01-05", "5.2"), hba1c("mid", "2027-01-20", "5.3")], "2027-04-20");
    expect(result.current.hba1c).toMatchObject({ eligibility: "provisional", score: null, reasons: expect.arrayContaining(["hba1c_evidence_expired"]), expiresOn: "2027-04-20" });
    expect(result.trace.reasons).toContain("hba1c:hba1c_evidence_expired");
  });

  it("does not call never-qualifying evidence expired", () => {
    const tooFew = [vo2("c1", "2027-02-10", "44"), vo2("c2", "2027-02-11", "44")];
    expect(run([...baselineVo2, ...tooFew], "2027-03-01").current.vo2?.reasons).toEqual(expect.arrayContaining(["vo2_evidence_missing"]));
    expect(run([...baselineVo2, ...tooFew], "2027-02-12").current.vo2?.reasons).toEqual(expect.arrayContaining(["vo2_minimum_readings"]));
  });

  it("needs three wearable VO₂ readings inside the 14-day window and expires when the oldest leaves", () => {
    const measurements = [...baselineVo2, vo2("c1", "2027-02-10", "44"), vo2("c2", "2027-02-15", "45"), vo2("c3", "2027-02-20", "46")];
    expect(run(measurements, "2027-02-23").current.vo2).toMatchObject({ eligibility: "eligible", expiresOn: "2027-02-24", expiryWindowDays: 14 });
    expect(run(measurements, "2027-02-24").current.vo2).toMatchObject({ eligibility: "provisional", reasons: expect.arrayContaining(["vo2_evidence_expired"]), expiresOn: "2027-02-24" });
  });

  it("keeps a laboratory VO₂ test for 90 days and lets a newer test replace it", () => {
    const lab = (id: string, date: string, value: string) => vo2(id, date, value, "Laboratory test");
    expect(run([lab("t1", "2027-01-05", "40"), lab("t2", "2027-03-01", "44")], "2027-03-31").current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["t2"], reading: "44", expiresOn: "2027-05-30", expiryWindowDays: 90 });
    expect(run([lab("t1", "2027-01-05", "40")], "2027-03-31").current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["t1"], expiresOn: "2027-04-05" });
  });

  it("accepts a slow test taken before the season as baseline, and the same test as current earns maintenance credit", () => {
    const result = runHba1c([hba1c("pre", "2026-12-01", "5.0")], "2027-02-15");
    expect(result.baseline.hba1c).toMatchObject({ eligibility: "eligible", selectedIds: ["pre"] });
    expect(result.current.hba1c).toMatchObject({ eligibility: "eligible", selectedIds: ["pre"], comparable: true, maintenanceEligible: true, expiresOn: "2027-03-01" });
  });

  it("applies configured evidence rules instead of the defaults", () => {
    const evidenceRules = { ...defaultEvidenceRules(), hba1c: { windowDays: 30, minimumReadings: 1 }, vo2: { ...defaultEvidenceRules().vo2, wearable: { windowDays: 21, minimumReadings: 2 } } };
    expect(runHba1c([hba1c("base", "2027-01-05", "5.2")], "2027-02-10", { evidenceRules }).current.hba1c).toMatchObject({ eligibility: "provisional", reasons: expect.arrayContaining(["hba1c_evidence_expired"]), expiresOn: "2027-02-04" });
    const pair = [vo2("c1", "2027-02-01", "44"), vo2("c2", "2027-02-18", "46")];
    expect(run([...baselineVo2, ...pair], "2027-02-20", { evidenceRules }).current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["c1", "c2"], reading: "45" });
  });
});
