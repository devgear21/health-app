// Runs a population through the pure engine exactly as calculation-worker.ts does, without a database.
// Used for many-seed invariant checks; the database path is covered by simulation-run.test.ts.
import { calculateParticipant, type CalculationMeasurement } from "@/domain/calculation/participant";
import type { ScoringConfig } from "@/domain/policies/config";
import { rankCompetition } from "@/domain/scoring/ranking";

import type { Rules } from "./harness-rules";
import type { ResultRow } from "./invariants";
import { SEASON, readingsFor, type Persona } from "../../scripts/synthetic-population";

const dayAfter = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const unit: Record<string, string> = { vo2_max: "ml/kg/min", waist_circumference: "cm", hba1c: "%", blood_pressure: "mmHg", body_fat: "%", sleep: "hours" };

function normalized(measurement: Record<string, unknown>): Record<string, unknown> {
  if (measurement.marker === "blood_pressure") return { systolic: measurement.systolic, diastolic: measurement.diastolic };
  if (measurement.marker === "sleep") return { durationHours: measurement.duration };
  return { value: measurement.value };
}

export function engineMeasurements(persona: Persona, transform: (rows: CalculationMeasurement[]) => CalculationMeasurement[] = (rows) => rows): CalculationMeasurement[] {
  return transform(readingsFor(persona).map((spec, index) => ({
    id: `${persona.key}-${String(index).padStart(4, "0")}`, marker: spec.measurement.marker, capturedAt: new Date(spec.capturedAt).toISOString(), submittedAt: "2026-12-01T00:00:00.000Z",
    normalizedPayload: normalized(spec.measurement), originalPayload: spec.measurement, normalizedUnit: unit[spec.measurement.marker] ?? "unknown",
    method: spec.method, deviceModel: spec.deviceModel, sourceTimeZone: "UTC",
    reviewEligible: spec.tag !== "rejected" && spec.tag !== "wrong_vo2", superseded: false,
  })));
}

export function runEngine(personas: Persona[], rules: Rules, transform?: (persona: Persona, rows: CalculationMeasurement[]) => CalculationMeasurement[]): ResultRow[] {
  const config: ScoringConfig = {
    version: "engine-sim", state: "frozen", activation: rules.activation, approvalsComplete: false,
    weights: rules.weights, activeMarkers: rules.activeMarkers, healthShare: rules.healthShare, improvementShare: rules.improvementShare,
    progressMode: rules.progressMode, progressGap: rules.progressGap, maintenanceCredit: rules.maintenanceCredit,
  };
  const calculations = personas.map((persona) => {
    const hasProfile = persona.scenario !== "no_profile" && persona.scenario !== "late_joiner";
    const calculation = calculateParticipant({
      participantId: persona.key, config, referenceVersion: rules.referenceVersion,
      profile: hasProfile ? { profileVersion: "1", ageBand: persona.ageBand, referenceCategory: persona.category, verifiedHeightCm: persona.heightCm.toFixed(1), heightVersion: "1", referenceVersion: rules.referenceVersion } : null,
      evidencePolicy: rules.evidencePolicy, healthyBands: rules.healthyBands,
      measurements: engineMeasurements(persona, transform ? (rows) => transform(persona, rows) : undefined),
      baselineWindow: { start: `${SEASON.baseline.startsOn}T00:00:00Z`, endExclusive: `${dayAfter(SEASON.baseline.endsOn)}T00:00:00Z` },
      currentWindow: { start: `${SEASON.endpoint.startsOn}T00:00:00Z`, endExclusive: `${dayAfter(SEASON.endpoint.endsOn)}T00:00:00Z` },
    });
    return { participantId: persona.key, trace: calculation.trace };
  });
  const rank = (pick: (trace: (typeof calculations)[number]["trace"]) => string | null) => new Map(rankCompetition(calculations.flatMap(({ participantId, trace }) => {
    const score = pick(trace);
    return score === null ? [] : [{ participantId, score }];
  })).map((row) => [row.participantId, row.rank]));
  const health = rank((trace) => trace.healthScore);
  const improvement = rank((trace) => trace.improvementScore);
  const overall = rank((trace) => trace.overallScore);
  return calculations.map(({ participantId, trace }) => ({
    participantId, eligibility: trace.status, reasons: trace.reasons,
    health: trace.healthScore, improvement: trace.improvementScore, overall: trace.overallScore,
    ranks: { health: health.get(participantId) ?? null, improvement: improvement.get(participantId) ?? null, overall: overall.get(participantId) ?? null },
    markers: trace.markers as ResultRow["markers"],
  }));
}
