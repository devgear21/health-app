import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { validateConfig } from "@/domain/policies/config";
import { canonical, Decimal } from "./decimal";
import { scoreProgress, selectImprovement } from "./progress";

export type MarkerEvidence = { selectedIds: string[]; score: string | null; eligibility: "eligible" | "provisional" | "withheld"; comparable: boolean; maintenanceEligible: boolean; reasons: string[] };
export type EngineInput = { config: ScoringConfig; baseline: Partial<Record<MarkerKey, MarkerEvidence>>; current: Partial<Record<MarkerKey, MarkerEvidence>> };

export type MarkerTrace = {
  baselineSelectedIds: string[]; currentSelectedIds: string[]; baselineScore: string; currentScore: string;
  rawChange: string; protectedProgress: string; cappedProgress: string; originalProgress: string;
  maintenanceEligible: boolean; maintenanceReason: string; selectedImprovement: string; weight: string;
  weightedHealth: string; weightedImprovement: string;
};

export type ParticipantScoreTrace = {
  configVersion: string; status: "eligible" | "provisional"; reasons: string[];
  markers: Partial<Record<MarkerKey, MarkerTrace>>;
  healthScore: string | null; improvementScore: string | null; overallScore: string | null;
};

export function scoreParticipant(input: EngineInput): ParticipantScoreTrace {
  const config = validateConfig(input.config);
  const reasons: string[] = [];
  for (const marker of config.activeMarkers) {
    const baseline = input.baseline[marker];
    const current = input.current[marker];
    if (!baseline) reasons.push(`${marker}:baseline_missing`);
    else if (baseline.eligibility !== "eligible" || baseline.score === null) reasons.push(...baseline.reasons.map((reason) => `${marker}:${reason}`));
    if (!current) reasons.push(`${marker}:current_missing`);
    else if (current.eligibility !== "eligible" || current.score === null) reasons.push(...current.reasons.map((reason) => `${marker}:${reason}`));
    if (baseline && current && !current.comparable) reasons.push(`${marker}:not_comparable`);
  }
  if (reasons.length) return { configVersion: config.version, status: "provisional", reasons: [...new Set(reasons)], markers: {}, healthScore: null, improvementScore: null, overallScore: null };

  const markers: Partial<Record<MarkerKey, MarkerTrace>> = {};
  let health = new Decimal(0);
  let improvement = new Decimal(0);
  for (const marker of config.activeMarkers) {
    const baseline = input.baseline[marker]!;
    const current = input.current[marker]!;
    const baselineScore = baseline.score!;
    const currentScore = current.score!;
    const protectedProgress = scoreProgress(baselineScore, currentScore, "protected", config.progressGap);
    const cappedProgress = scoreProgress(baselineScore, currentScore, "capped", config.progressGap);
    const originalProgress = scoreProgress(baselineScore, currentScore, "original", config.progressGap);
    const chosenProgress = { protected: protectedProgress, capped: cappedProgress, original: originalProgress }[config.progressMode];
    const selectedImprovement = selectImprovement(chosenProgress, current.maintenanceEligible, config.maintenanceCredit);
    const weight = new Decimal(config.weights[marker]);
    const weightedHealth = new Decimal(currentScore).times(weight).div(100);
    const weightedImprovement = new Decimal(selectedImprovement).times(weight).div(100);
    health = health.plus(weightedHealth);
    improvement = improvement.plus(weightedImprovement);
    markers[marker] = {
      baselineSelectedIds: [...baseline.selectedIds], currentSelectedIds: [...current.selectedIds], baselineScore, currentScore,
      rawChange: canonical(new Decimal(currentScore).minus(baselineScore)), protectedProgress, cappedProgress, originalProgress,
      maintenanceEligible: current.maintenanceEligible,
      maintenanceReason: current.maintenanceEligible ? "approved_healthy_band_maintained" : "not_eligible",
      selectedImprovement, weight: config.weights[marker], weightedHealth: canonical(weightedHealth), weightedImprovement: canonical(weightedImprovement),
    };
  }
  const overall = health.times(config.healthShare).div(100).plus(improvement.times(config.improvementShare).div(100));
  return { configVersion: config.version, status: "eligible", reasons: [], markers, healthScore: canonical(health), improvementScore: canonical(improvement), overallScore: canonical(overall) };
}
