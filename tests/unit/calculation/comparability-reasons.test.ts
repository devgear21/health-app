import { describe, expect, it } from "vitest";

import { calculateParticipant, type CalculationMeasurement } from "@/domain/calculation/participant";
import { projectEvidenceIssues } from "@/domain/operations/evidence-issues";
import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";

// Issue 20: a baseline/current switch reaches the trace (and the operations list) as a method or device change.
const profile = { profileVersion: "profile-v1", ageBand: "20-29", referenceCategory: "Male" as const, verifiedHeightCm: "180", heightVersion: "height-v1", referenceVersion: "synthetic-ref-v1" };
const config = (marker: MarkerKey): ScoringConfig => ({
  version: "cmp-v1", state: "frozen", activation: "simulation_only", approvalsComplete: false,
  weights: { vo2: "0", waist_height: "0", hba1c: "0", resting_heart_rate: "0", body_fat: "0", sleep: "0", [marker]: "100" },
  activeMarkers: [marker], healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
});
const m = (o: Partial<CalculationMeasurement> & Pick<CalculationMeasurement, "id" | "marker" | "capturedAt" | "normalizedPayload">): CalculationMeasurement =>
  ({ submittedAt: o.capturedAt, originalPayload: {}, normalizedUnit: "x", method: "Laboratory test", deviceModel: "lab-a", reviewEligible: true, superseded: false, ...o });
const run = (marker: MarkerKey, measurements: CalculationMeasurement[]) => calculateParticipant({
  participantId: "p", config: config(marker), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy: { sleepMode: "duration-only" }, evidenceRules: defaultEvidenceRules(),
  healthyBands: {}, measurements, baselineWindow: { start: "2027-01-01T00:00:00Z", endExclusive: "2027-01-15T00:00:00Z" }, asOf: "2027-03-14",
});
const issues = (reasons: string[]) => projectEvidenceIssues({ snapshots: [{ participantId: "p", alias: "Alex", reasonCodes: reasons }] }).map((issue) => `${issue.marker}:${issue.category}`);
const vo2 = (id: string, day: string, method: string, deviceModel: string) => m({ id, marker: "vo2_max", capturedAt: `${day}T08:00:00Z`, normalizedPayload: { value: "44" }, method, deviceModel });

describe("comparability reasons in the trace", () => {
  it("a device switch with the same method is a device change, listed as a device mismatch", () => {
    const r = run("vo2", [vo2("b", "2027-01-10", "Laboratory test", "lab-a"), vo2("c", "2027-03-10", "Laboratory test", "lab-b")]);
    expect(r.current.vo2).toMatchObject({ eligibility: "eligible", comparable: false });
    expect(r.trace.reasons).toEqual(expect.arrayContaining(["vo2:not_comparable", "vo2:device_changed"]));
    expect(r.trace.reasons).not.toContain("vo2:method_changed");
    expect(issues(r.trace.reasons)).toEqual(["vo2:device_mismatch"]);
  });

  it("a method switch on the same device is a method change, listed as a method mismatch", () => {
    const r = run("vo2", [vo2("b", "2027-01-10", "Laboratory test", "lab-a"), vo2("c", "2027-03-10", "Treadmill test (FRIEND)", "lab-a")]);
    expect(r.trace.reasons).toEqual(expect.arrayContaining(["vo2:not_comparable", "vo2:method_changed"]));
    expect(r.trace.reasons).not.toContain("vo2:device_changed");
    expect(issues(r.trace.reasons)).toEqual(["vo2:method_mismatch"]);
  });

  it("a switch of both method and device reports both", () => {
    const r = run("vo2", [vo2("b", "2027-01-10", "Laboratory test", "lab-a"), vo2("c", "2027-03-10", "Treadmill test (FRIEND)", "lab-b")]);
    expect(r.trace.reasons).toEqual(expect.arrayContaining(["vo2:method_changed", "vo2:device_changed"]));
    expect(issues(r.trace.reasons)).toEqual(["vo2:device_mismatch", "vo2:method_mismatch"]);
  });

  it("a missing baseline is reported as missing, not as a method or device change", () => {
    const r = run("vo2", [vo2("c", "2027-03-10", "Laboratory test", "lab-b")]);
    expect(r.current.vo2).toMatchObject({ eligibility: "eligible", comparable: false });
    expect(r.trace.reasons.filter((reason) => /_changed$/.test(reason))).toEqual([]);
  });

  it("a waist protocol change and a body fat condition change still make the marker not comparable", () => {
    const w = (id: string, at: string, method: string) => m({ id, marker: "waist_circumference", capturedAt: at, normalizedPayload: { value: "90" }, method, deviceModel: undefined });
    const waist = run("waist_height", [w("a", "2027-01-10T08:00:00Z", "Tape A"), w("b", "2027-01-10T08:05:00Z", "Tape A"), w("c", "2027-03-10T08:00:00Z", "Tape B"), w("d", "2027-03-10T08:05:00Z", "Tape B")]);
    expect(waist.current.waist_height).toMatchObject({ eligibility: "eligible", comparable: false });
    expect(issues(waist.trace.reasons)).toEqual(["waist_height:method_mismatch"]);

    const f = (id: string, day: string, conditionKey: string) => m({ id, marker: "body_fat", capturedAt: `${day}T08:00:00Z`, normalizedPayload: { value: "18" }, originalPayload: { conditionKey }, method: "DEXA", deviceModel: "scanner" });
    const days = (month: string) => ["10", "11", "12"].map((day) => `2027-${month}-${day}`);
    const bodyFat = run("body_fat", [...days("01").map((d, i) => f(`b${i}`, d, "fasted")), ...days("03").map((d, i) => f(`c${i}`, d, "after-meal"))]);
    expect(bodyFat.current.body_fat).toMatchObject({ eligibility: "eligible", comparable: false });
  });

  it("matching windows stay comparable with no comparability reasons", () => {
    const r = run("vo2", [vo2("b", "2027-01-10", "Laboratory test", "lab-a"), vo2("c", "2027-03-10", "Laboratory test", "lab-a")]);
    expect(r.current.vo2).toMatchObject({ eligibility: "eligible", comparable: true });
    expect(r.trace.reasons).toEqual([]);
  });
});
