// (c) Many seeded populations and every draft policy lever, checked against the invariants.
// Engine-only (no database), so it also runs in the default `pnpm test`.
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { vo2SingleTestMethods } from "@/domain/evidence/methods";

import { runEngine } from "./engine-run";
import { draftRules, fiveMarkerRules, type Rules } from "./harness-rules";
import { invariantViolations } from "./invariants";
import { buildPopulation } from "../../scripts/synthetic-population";

const policyArbitrary = fc.record({
  maintenanceCredit: fc.constantFrom("0", "25", "50"),
  progressMode: fc.constantFrom("protected" as const, "capped" as const),
  sleepMode: fc.constantFrom("duration-only" as const, "combined" as const),
  fiveMarkers: fc.boolean(),
}).map(({ maintenanceCredit, progressMode, sleepMode, fiveMarkers }) => {
  const rules: Rules = { ...draftRules, maintenanceCredit, progressMode, evidencePolicy: { ...draftRules.evidencePolicy, sleepMode } };
  return fiveMarkers ? fiveMarkerRules(rules) : rules;
});

// Set SIM_RUNS for a deeper sweep (e.g. SIM_RUNS=500); defaults keep `pnpm test` fast.
const runs = (fallback: number) => Number(process.env.SIM_RUNS ?? fallback);
const TIMEOUT = 600_000;

const policyOf = (rules: Rules) => ({ healthShare: rules.healthShare, improvementShare: rules.improvementShare, maintenanceCredit: rules.maintenanceCredit, healthyBandMinimum: "80" });

describe("Simulation invariants across seeded populations", () => {
  it("hold for every population and every draft policy lever", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 2 ** 31 - 1 }), policyArbitrary, (seed, rules) => {
      const rows = runEngine(buildPopulation(seed, 30), rules);
      expect(invariantViolations(rows, policyOf(rules))).toEqual([]);
    }), { numRuns: runs(25), seed: 20271 });
  }, TIMEOUT);

  it("do not depend on the order evidence arrives in", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 2 ** 31 - 1 }), fc.integer(), (seed, shuffleSeed) => {
      const personas = buildPopulation(seed, 10);
      const reference = runEngine(personas, draftRules);
      const shuffled = runEngine(personas, draftRules, (_, rows) => {
        const copy = [...rows];
        let state = shuffleSeed >>> 0;
        for (let i = copy.length - 1; i > 0; i -= 1) {
          state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
          const j = state % (i + 1);
          [copy[i], copy[j]] = [copy[j]!, copy[i]!];
        }
        return copy;
      });
      expect(shuffled).toEqual(reference);
    }), { numRuns: runs(10), seed: 20272 });
  }, TIMEOUT);

  it("never treat a marker with removed evidence as zero: the participant becomes unranked instead", () => {
    const markers = ["vo2_max", "waist_circumference", "hba1c", "resting_heart_rate", "body_fat", "sleep"] as const;
    fc.assert(fc.property(fc.integer({ min: 1, max: 2 ** 31 - 1 }), fc.constantFrom(...markers), fc.constantFrom("baseline", "endpoint"), (seed, marker, window) => {
      const personas = buildPopulation(seed, 6);
      const target = personas.at(-1)!;
      const endpointStart = Date.parse("2027-03-18T00:00:00Z");
      // Current evidence is whatever lies inside the marker's scoring window ending on the season's last day (90 days for slow tests).
      const scoringWindowStart = (method: string) => Date.parse("2027-04-01T00:00:00Z") - (marker === "hba1c" || vo2SingleTestMethods.includes(method) ? 90 : 14) * 86_400_000;
      const rows = runEngine(personas, draftRules, (persona, readings) => persona.key !== target.key ? readings
        : readings.filter((reading) => reading.marker !== marker || (window === "baseline" ? Date.parse(reading.capturedAt) >= endpointStart : Date.parse(reading.capturedAt) < scoringWindowStart(reading.method))));
      const row = rows.find((candidate) => candidate.participantId === target.key)!;
      expect(row).toMatchObject({ eligibility: "provisional", overall: null, ranks: { overall: null } });
      expect(row.reasons.length).toBeGreaterThan(0);
      expect(invariantViolations(rows, policyOf(draftRules))).toEqual([]);
    }), { numRuns: runs(15), seed: 20273 });
  }, TIMEOUT);

  it("scale every weighted score by the same factor when every marker is maintained (no hidden marker)", () => {
    const rows = runEngine(buildPopulation(1, 0), draftRules);
    expect(rows.find((row) => row.participantId === "maintainer")).toMatchObject({ health: "100", improvement: "25", overall: "77.5" });
  });
});
