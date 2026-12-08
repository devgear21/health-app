import { describe, expect, it } from "vitest";

import { seasonWindowsValid } from "@/contracts/seasons";
import { calculateParticipant } from "@/domain/calculation/participant";
import { expiringSoon } from "@/domain/dashboard/home";
import { weeklyStreak } from "@/domain/engagement/badges";
import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";
import { whatsDue, type DueRun } from "@/domain/scheduling/whats-due";

import { dailyUpdateTimes, demoFriends, demoNextSeason, demoReadings, demoSeason, demoTester, type DemoReading } from "../../../scripts/synthetic-demo";

const today = "2026-11-21";
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const now = new Date("2026-11-21T10:00:00Z");

/** Runs "what's due" at each trigger time, as the seed does, remembering what is already queued. */
function scheduledRuns(times: Date[]): DueRun[] {
  const season = demoSeason(today);
  const runs: DueRun[] = [];
  for (const time of times) {
    const due = whatsDue({ now: time, seasons: [{ seasonId: "demo", groupId: "group", baselineEndsOn: season.baseline.endsOn, endsOn: season.endsOn, queuedRunKeys: runs.map((run) => run.key) }] });
    runs.push(...due.runs);
  }
  return runs;
}

describe("synthetic demo season", () => {
  it("is live today, with its baseline window already closed", () => {
    const season = demoSeason(today);
    expect(seasonWindowsValid({ startsOn: season.startsOn, endsOn: season.endsOn, baselineStartsOn: season.baseline.startsOn, baselineEndsOn: season.baseline.endsOn })).toBe(true);
    expect(season.baseline.endsOn < today).toBe(true);
    expect(season.startsOn <= today && today <= season.endsOn).toBe(true);
  });

  it("triggers the daily update often enough for at least seven daily publications, none in the future", () => {
    const times = dailyUpdateTimes(today, now);
    expect(times.every((time) => time <= now)).toBe(true);
    const runs = scheduledRuns(times);
    expect(runs.every((run) => run.kind === "daily")).toBe(true);
    expect(new Set(runs.map((run) => run.dueOn)).size).toBeGreaterThanOrEqual(7);
  });
});

const markers: MarkerKey[] = ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"];
const config: ScoringConfig = {
  version: "demo", state: "frozen", activation: "simulation_only", approvalsComplete: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: markers, healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
};
const units: Record<string, string> = { vo2_max: "ml/kg/min", waist_circumference: "cm", hba1c: "%", resting_heart_rate: "bpm", body_fat: "%", sleep: "hours" };

/** The tester's standing as a calculation run cut off at `cutoffAt` sees it: only readings entered and taken by then. */
function calculate(readings: DemoReading[], cutoffAt: Date, asOf: string) {
  const season = demoSeason(today);
  const persona = demoTester;
  const seen = readings.filter((reading) => Date.parse(reading.submittedAt) <= cutoffAt.getTime() && Date.parse(reading.capturedAt) <= cutoffAt.getTime());
  return calculateParticipant({
    participantId: "tester", config, referenceVersion: "synthetic-ref-v1",
    profile: { profileVersion: "1", ageBand: persona.ageBand, referenceCategory: persona.category, verifiedHeightCm: persona.heightCm.toFixed(1), heightVersion: "1", referenceVersion: "synthetic-ref-v1" },
    evidencePolicy: { sleepMode: "combined" }, evidenceRules: defaultEvidenceRules(),
    healthyBands: Object.fromEntries(markers.map((marker) => [marker, { minimum: "80" }])) as never,
    measurements: seen.map((reading, index) => ({
      id: `m-${index}`, marker: reading.measurement.marker, capturedAt: new Date(reading.capturedAt).toISOString(), submittedAt: reading.submittedAt,
      normalizedPayload: reading.measurement.marker === "sleep" ? { durationHours: reading.measurement.duration } : { value: reading.measurement.value },
      originalPayload: reading.measurement, normalizedUnit: units[reading.measurement.marker] ?? "unknown",
      method: reading.method, deviceModel: reading.deviceModel, sourceTimeZone: "UTC", reviewEligible: true, superseded: false,
    })),
    baselineWindow: { start: `${season.baseline.startsOn}T00:00:00Z`, endExclusive: `${addDays(season.baseline.endsOn, 1)}T00:00:00Z` },
    asOf,
  });
}

/** The trace as the calculation worker stores it on a score snapshot, with the evidence alongside. */
const storedTrace = (calculation: ReturnType<typeof calculate>) => ({ ...calculation.trace, evidence: { baseline: calculation.baseline, current: calculation.current } });

describe("synthetic demo readings", () => {
  const readings = demoReadings(demoTester, demoSeason(today), today, { letExpire: "hba1c" });

  it("keep a steadily logging participant ranked on every daily publication", () => {
    const runs = scheduledRuns(dailyUpdateTimes(today, now));
    for (const run of runs) expect(calculate(readings, run.cutoffAt, run.dueOn).trace.status, run.dueOn).toBe("eligible");
  });

  it("give a steadily logging participant a weekly streak of several weeks", () => {
    expect(weeklyStreak({ submittedAt: readings.map((reading) => reading.submittedAt), timeZone: "Etc/UTC", asOf: now.toISOString() })).toBeGreaterThanOrEqual(3);
  });

  it("leave the chosen marker counting today but expiring within seven days", () => {
    const trace = storedTrace(calculate(readings, now, today));
    expect(expiringSoon({ trace, today, activeMarkers: markers }).map((entry) => entry.marker)).toContain("hba1c");
  });

  it("keep every marker counting beyond the week when none is chosen to expire", () => {
    const trace = storedTrace(calculate(demoReadings(demoTester, demoSeason(today), today), now, today));
    expect(trace.status).toBe("eligible");
    expect(expiringSoon({ trace, today, activeMarkers: markers }).map((entry) => entry.marker)).not.toContain("hba1c");
  });
});

describe("synthetic demo friends and next season", () => {
  it("has a next season with valid windows that starts after the live one ends", () => {
    const next = demoNextSeason(today);
    expect(seasonWindowsValid({ startsOn: next.startsOn, endsOn: next.endsOn, baselineStartsOn: next.baseline.startsOn, baselineEndsOn: next.baseline.endsOn })).toBe(true);
    expect(next.startsOn > demoSeason(today).endsOn).toBe(true);
  });

  it("gives the demo sign-in (participant 1) friends, one incoming and one sent open request, each pair used once", () => {
    const { friendships, openRequests } = demoFriends;
    expect(friendships.filter((pair) => pair.includes(1)).length).toBeGreaterThanOrEqual(2);
    expect(friendships.some((pair) => !pair.includes(1))).toBe(true);
    expect(openRequests.filter((request) => request.to === 1)).toHaveLength(1);
    expect(openRequests.filter((request) => request.from === 1)).toHaveLength(1);
    const pairs = [...friendships, ...openRequests.map((request) => [request.from, request.to] as const)];
    expect(pairs.every(([a, b]) => a !== b && a >= 1 && b >= 1 && a <= 30 && b <= 30)).toBe(true);
    const keys = pairs.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
