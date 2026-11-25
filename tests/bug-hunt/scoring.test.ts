import { describe, expect, it } from "vitest";

import { calculateParticipant, type CalculationMeasurement } from "@/domain/calculation/participant";
import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";
import { scoreParticipant } from "@/domain/scoring/engine";
import { projectCategoryAwards } from "@/domain/engagement/category-awards";

const profile = { profileVersion: "profile-v1", ageBand: "20-29", referenceCategory: "Male" as const, verifiedHeightCm: "180", heightVersion: "height-v1", referenceVersion: "synthetic-ref-v1" };
const evidenceRules = defaultEvidenceRules();

function config(marker: MarkerKey): ScoringConfig {
  return {
    version: "bh-v1", state: "frozen", activation: "simulation_only", approvalsComplete: false,
    weights: { vo2: "0", waist_height: "0", hba1c: "0", resting_heart_rate: "0", body_fat: "0", sleep: "0", [marker]: "100" },
    activeMarkers: [marker], healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
  };
}
const m = (o: Partial<CalculationMeasurement> & Pick<CalculationMeasurement, "id" | "marker" | "capturedAt" | "normalizedPayload">): CalculationMeasurement =>
  ({ submittedAt: o.capturedAt, originalPayload: {}, normalizedUnit: "x", method: "Wearable estimate", deviceModel: "watch-a", reviewEligible: true, superseded: false, ...o });
const run = (marker: MarkerKey, measurements: CalculationMeasurement[], asOf: string, rules = evidenceRules) => calculateParticipant({
  participantId: "p", config: config(marker), referenceVersion: "synthetic-ref-v1", profile, evidencePolicy: { sleepMode: "duration-only" }, evidenceRules: rules,
  healthyBands: {}, measurements, baselineWindow: { start: "2027-01-01T00:00:00Z", endExclusive: "2027-01-15T00:00:00Z" }, asOf,
});

describe("scoring bug hunt", () => {
  // SCORE-1 (fixed, issue 02): waist scores from the latest duplicate set that qualifies on its own.
  describe("waist: latest qualifying pair", () => {
    const w = (id: string, at: string, value: string, method = "Tape measure (standard protocol)") => m({ id, marker: "waist_circumference", capturedAt: at, normalizedPayload: { value }, method, deviceModel: undefined });

    it("an earlier qualifying pair still counts after one stray newer reading", () => {
      const r = run("waist_height", [w("a", "2027-03-05T08:00:00Z", "90"), w("b", "2027-03-05T08:05:00Z", "90.4"), w("c", "2027-03-10T08:00:00Z", "95")], "2027-03-14");
      expect(r.current.waist_height).toMatchObject({ eligibility: "eligible", selectedIds: ["a", "b"], reading: "0.501111111111" });
    });
    it("of two valid pairs in the window, the newer pair is used", () => {
      const r = run("waist_height", [w("a", "2027-03-02T08:00:00Z", "90"), w("b", "2027-03-02T08:05:00Z", "90.4"), w("c", "2027-03-06T08:00:00Z", "88"), w("d", "2027-03-06T08:05:00Z", "88.2"), w("e", "2027-03-10T08:00:00Z", "95")], "2027-03-14");
      expect(r.current.waist_height).toMatchObject({ eligibility: "eligible", selectedIds: ["c", "d"] });
    });
    it("stays provisional when no pair in the window is within the spread", () => {
      const r = run("waist_height", [w("a", "2027-03-02T08:00:00Z", "90"), w("b", "2027-03-06T08:00:00Z", "92"), w("c", "2027-03-10T08:00:00Z", "95")], "2027-03-14");
      expect(r.current.waist_height).toMatchObject({ eligibility: "provisional", reasons: ["waist_duplicate_spread_exceeded"] });
    });
    it("an earlier same-protocol pair is used when the newest pair mixes protocols", () => {
      const r = run("waist_height", [w("a", "2027-03-02T08:00:00Z", "90"), w("b", "2027-03-02T08:05:00Z", "90.2"), w("c", "2027-03-10T08:00:00Z", "90.1", "Tape measure (other protocol)")], "2027-03-14");
      expect(r.current.waist_height).toMatchObject({ eligibility: "eligible", selectedIds: ["a", "b"] });
    });
    it("expires when the chosen pair leaves the window, not when the stray reading does", () => {
      const r = run("waist_height", [w("a", "2027-03-05T08:00:00Z", "90"), w("b", "2027-03-05T08:05:00Z", "90.4"), w("c", "2027-03-10T08:00:00Z", "95")], "2027-03-14");
      expect(r.current.waist_height?.expiresOn).toBe("2027-03-19"); // the a/b pair leaves the 14-day window
    });
  });
  // SCORE-2 (fixed, issue 01): VO2 scores from the latest evidence set that qualifies on its own.
  describe("vo2: latest qualifying run", () => {
    const v = (id: string, d: string, dev: string, value = "45") => m({ id, marker: "vo2_max", capturedAt: `${d}T08:00:00Z`, normalizedPayload: { value }, deviceModel: dev });
    const lab = m({ id: "lab", marker: "vo2_max", capturedAt: "2027-03-01T08:00:00Z", normalizedPayload: { value: "44" }, method: "Laboratory test", deviceModel: "lab" });

    it("three same-watch readings still qualify after one reading from a new watch", () => {
      const r = run("vo2", [v("a", "2027-03-02", "watch-a"), v("b", "2027-03-04", "watch-a"), v("c", "2027-03-06", "watch-a"), v("d", "2027-03-10", "watch-b")], "2027-03-14");
      expect(r.current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["a", "b", "c"] });
    });
    it("an eligible lab test in window is not discarded because newer wearables disagree on device", () => {
      const r = run("vo2", [lab, v("a", "2027-03-04", "watch-a"), v("b", "2027-03-06", "watch-b"), v("c", "2027-03-08", "watch-a")], "2027-03-14");
      expect(r.current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["lab"], reading: "44" });
    });
    it("a newer qualifying same-device wearable run replaces an older lab test", () => {
      const r = run("vo2", [lab, v("a", "2027-03-04", "watch-a"), v("b", "2027-03-06", "watch-a"), v("c", "2027-03-08", "watch-a")], "2027-03-14");
      expect(r.current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["a", "b", "c"] });
    });
    it("stays provisional when wearables are mixed and no device reaches the minimum", () => {
      const r = run("vo2", [v("a", "2027-03-04", "watch-a"), v("b", "2027-03-06", "watch-b"), v("c", "2027-03-08", "watch-a")], "2027-03-14");
      expect(r.current.vo2).toMatchObject({ eligibility: "provisional", reasons: ["vo2_method_or_device_mismatch"] });
    });
    it("a lab test wins a tie with a wearable series ending at the same instant", () => {
      const sameTime = m({ ...lab, id: "lab", capturedAt: "2027-03-08T08:00:00Z" });
      const r = run("vo2", [v("a", "2027-03-04", "watch-a"), v("b", "2027-03-06", "watch-a"), v("c", "2027-03-08", "watch-a"), sameTime], "2027-03-14");
      expect(r.current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["lab"] });
    });
    it("two device series ending at the same instant give the same choice whatever the input order", () => {
      const readings = [v("a1", "2027-03-02", "watch-a", "40"), v("a2", "2027-03-04", "watch-a", "40"), v("a3", "2027-03-08", "watch-a", "40"),
        v("b1", "2027-03-03", "watch-b", "50"), v("b2", "2027-03-05", "watch-b", "50"), v("b3", "2027-03-08", "watch-b", "50")];
      const forward = run("vo2", readings, "2027-03-14").current.vo2;
      const reversed = run("vo2", [...readings].reverse(), "2027-03-14").current.vo2;
      expect(forward?.eligibility).toBe("eligible");
      expect(reversed?.selectedIds).toEqual(forward?.selectedIds);
    });
    it("with a two-test minimum, an earlier eligible pair is used when the newest pair mixes methods", () => {
      const rules = { ...evidenceRules, vo2: { ...evidenceRules.vo2, singleTest: { ...evidenceRules.vo2.singleTest, minimumReadings: 2 } } };
      const t = (id: string, d: string, method: string) => m({ id, marker: "vo2_max", capturedAt: `${d}T08:00:00Z`, normalizedPayload: { value: "44" }, method, deviceModel: "lab" });
      const r = run("vo2", [t("l0", "2027-03-01", "Laboratory test"), t("l1", "2027-03-03", "Laboratory test"), t("l2", "2027-03-05", "Treadmill test (FRIEND)")], "2027-03-14", rules);
      expect(r.current.vo2).toMatchObject({ eligibility: "eligible", selectedIds: ["l0", "l1"] });
    });
  });
  // SCORE-3 (fixed, issue 05): sleep is comparable only when every night used shares one method and device.
  describe("sleep: comparable only when every night shares one method and device", () => {
    const s = (id: string, d: string, dev: string) => m({ id, marker: "sleep", capturedAt: `${d}T07:00:00Z`, normalizedPayload: { durationHours: "7.5" }, method: "Wearable", deviceModel: dev });
    const days = (from: number, n: number, month: string) => Array.from({ length: n }, (_, i) => `2027-${month}-${String(from + i).padStart(2, "0")}`);
    it("a current window mostly on another device is not comparable with the baseline device", () => {
      const base = days(1, 12, "01").map((d, i) => s(`b${i}`, d, "ring-a"));
      const cur = [s("c0", "2027-03-01", "ring-a"), ...days(2, 12, "03").map((d, i) => s(`c${i + 1}`, d, "watch-b"))];
      const r = run("sleep", [...base, ...cur], "2027-03-14");
      expect(r.current.sleep?.comparable).toBe(false);
    });
    it("two windows that both mix the same devices are not comparable", () => {
      const base = [s("b0", "2027-01-01", "ring-a"), ...days(2, 12, "01").map((d, i) => s(`b${i + 1}`, d, "watch-b"))];
      const cur = [s("c0", "2027-03-01", "ring-a"), ...days(2, 12, "03").map((d, i) => s(`c${i + 1}`, d, "watch-b"))];
      const r = run("sleep", [...base, ...cur], "2027-03-14");
      expect(r.current.sleep?.comparable).toBe(false);
    });
    it("windows on the same single device stay comparable", () => {
      const base = days(1, 12, "01").map((d, i) => s(`b${i}`, d, "ring-a"));
      const cur = days(1, 13, "03").map((d, i) => s(`c${i}`, d, "ring-a"));
      const r = run("sleep", [...base, ...cur], "2027-03-14");
      expect(r.current.sleep).toMatchObject({ eligibility: "eligible", comparable: true });
    });
  });
  // SCORE-4 (fixed, issue 09): Most Improved Overall is left out when the top improvement score is not above 0.
  it("awards: Most Improved Overall is not given when nobody improved", () => {
    const trace = { markers: {} };
    const awards = projectCategoryAwards([{ participantId: "a", alias: "A", healthRank: 1, improvementRank: 1, improvementScore: "0", trace }, { participantId: "b", alias: "B", healthRank: 2, improvementRank: 1, improvementScore: "0", trace }]);
    expect(awards.map((a) => a.key)).not.toContain("most_improved");
  });
  // BUG SCORE-5: shareWeights throws for a valid config when covered markers all weigh 0 (engine.ts:59, config.ts:49)
  it.fails("engine: zero-weight active marker sharing does not crash", () => {
    const cfg: ScoringConfig = { ...config("vo2"), weights: { ...config("vo2").weights, sleep: "0" }, activeMarkers: ["vo2", "sleep"], minimumMarkers: 1, requiredMarkers: ["sleep"] };
    const ev = { selectedIds: ["x"], score: "50", eligibility: "eligible" as const, comparable: true, maintenanceEligible: false, reasons: [] };
    expect(() => scoreParticipant({ config: cfg, baseline: { sleep: ev }, current: { sleep: ev } })).not.toThrow();
  });
});
