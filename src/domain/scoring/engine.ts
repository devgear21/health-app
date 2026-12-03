import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { shareWeights, validateConfig } from "@/domain/policies/config";
import { canonical, Decimal } from "./decimal";
import { scoreProgress, selectImprovement } from "./progress";

export type MarkerEvidence = {
  selectedIds: string[]; score: string | null; eligibility: "eligible" | "provisional" | "withheld"; comparable: boolean; maintenanceEligible: boolean; reasons: string[];
  /** When not comparable with the baseline, what differs (e.g. `device_changed`). */
  comparabilityReasons?: string[];
  /** The combined reading behind the score, in the marker's display unit. For display only. */
  reading?: string;
  /**
   * The date (YYYY-MM-DD) the evidence behind this marker stops counting if nothing new arrives:
   * the first as-of date at which the marker would no longer qualify. On an expired marker, the date it expired.
   */
  expiresOn?: string;
  /** The scoring window length (days) of the evidence that leaves on `expiresOn`; it sets how early the warning comes. */
  expiryWindowDays?: number;
};
export type EngineInput = { config: ScoringConfig; baseline: Partial<Record<MarkerKey, MarkerEvidence>>; current: Partial<Record<MarkerKey, MarkerEvidence>> };

export type MarkerTrace = {
  baselineSelectedIds: string[]; currentSelectedIds: string[]; baselineScore: string; currentScore: string;
  rawChange: string; protectedProgress: string; cappedProgress: string; originalProgress: string;
  maintenanceEligible: boolean; maintenanceReason: string; selectedImprovement: string;
  /** The weight actually applied: the configured weight, shared up when the participant is missing a marker. */
  weight: string; configuredWeight: string;
  weightedHealth: string; weightedImprovement: string;
};

export type ParticipantScoreTrace = {
  configVersion: string; status: "eligible" | "provisional"; reasons: string[];
  markers: Partial<Record<MarkerKey, MarkerTrace>>;
  /** Active markers with eligible, comparable baseline and current evidence. Absent on snapshots from before coverage rules. */
  coveredMarkers?: MarkerKey[]; missingMarkers?: MarkerKey[];
  healthScore: string | null; improvementScore: string | null; overallScore: string | null;
};

export function scoreParticipant(input: EngineInput): ParticipantScoreTrace {
  const config = validateConfig(input.config);
  const reasons: string[] = [];
  const coveredMarkers: MarkerKey[] = [];
  const missingMarkers: MarkerKey[] = [];
  for (const marker of config.activeMarkers) {
    const baseline = input.baseline[marker];
    const current = input.current[marker];
    const markerReasons: string[] = [];
    if (!baseline) markerReasons.push(`${marker}:baseline_missing`);
    else if (baseline.eligibility !== "eligible" || baseline.score === null) markerReasons.push(...baseline.reasons.map((reason) => `${marker}:${reason}`));
    if (!current) markerReasons.push(`${marker}:current_missing`);
    else if (current.eligibility !== "eligible" || current.score === null) markerReasons.push(...current.reasons.map((reason) => `${marker}:${reason}`));
    if (baseline && current && !current.comparable) markerReasons.push(`${marker}:not_comparable`, ...(current.comparabilityReasons ?? []).map((reason) => `${marker}:${reason}`));
    if (markerReasons.length) { missingMarkers.push(marker); reasons.push(...markerReasons); } else coveredMarkers.push(marker);
  }
  const minimumMarkers = config.minimumMarkers ?? config.activeMarkers.length;
  const requiredMarkers = config.requiredMarkers ?? config.activeMarkers;
  // Configurations without coverage rules keep the reason codes they always produced.
  if (config.requiredMarkers) for (const marker of requiredMarkers) if (missingMarkers.includes(marker)) reasons.push(`coverage:required_marker_missing:${marker}`);
  if (config.minimumMarkers !== undefined && coveredMarkers.length < minimumMarkers) reasons.push(`coverage:below_minimum:${coveredMarkers.length}_of_${minimumMarkers}`);
  const ranked = coveredMarkers.length >= minimumMarkers && requiredMarkers.every((marker) => coveredMarkers.includes(marker));
  if (!ranked) return { configVersion: config.version, status: "provisional", reasons: [...new Set(reasons)], markers: {}, coveredMarkers, missingMarkers, healthScore: null, improvementScore: null, overallScore: null };

  const weights = missingMarkers.length ? shareWeights(config.weights, coveredMarkers) : config.weights;
  const markers: Partial<Record<MarkerKey, MarkerTrace>> = {};
  let health = new Decimal(0);
  let improvement = new Decimal(0);
  for (const marker of coveredMarkers) {
    const baseline = input.baseline[marker]!;
    const current = input.current[marker]!;
    const baselineScore = baseline.score!;
    const currentScore = current.score!;
    const protectedProgress = scoreProgress(baselineScore, currentScore, "protected", config.progressGap);
    const cappedProgress = scoreProgress(baselineScore, currentScore, "capped", config.progressGap);
    const originalProgress = scoreProgress(baselineScore, currentScore, "original", config.progressGap);
    const chosenProgress = { protected: protectedProgress, capped: cappedProgress, original: originalProgress }[config.progressMode];
    const selectedImprovement = selectImprovement(chosenProgress, current.maintenanceEligible, config.maintenanceCredit);
    const weight = new Decimal(weights[marker]!);
    const weightedHealth = new Decimal(currentScore).times(weight).div(100);
    const weightedImprovement = new Decimal(selectedImprovement).times(weight).div(100);
    health = health.plus(weightedHealth);
    improvement = improvement.plus(weightedImprovement);
    markers[marker] = {
      baselineSelectedIds: [...baseline.selectedIds], currentSelectedIds: [...current.selectedIds], baselineScore, currentScore,
      rawChange: canonical(new Decimal(currentScore).minus(baselineScore)), protectedProgress, cappedProgress, originalProgress,
      maintenanceEligible: current.maintenanceEligible,
      maintenanceReason: current.maintenanceEligible ? "approved_healthy_band_maintained" : "not_eligible",
      selectedImprovement, weight: weights[marker]!, configuredWeight: config.weights[marker], weightedHealth: canonical(weightedHealth), weightedImprovement: canonical(weightedImprovement),
    };
  }
  const overall = health.times(config.healthShare).div(100).plus(improvement.times(config.improvementShare).div(100));
  return { configVersion: config.version, status: "eligible", reasons: [...new Set(reasons)], markers, coveredMarkers, missingMarkers, healthScore: canonical(health), improvementScore: canonical(improvement), overallScore: canonical(overall) };
}
