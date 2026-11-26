export type MarkerKey = "vo2" | "waist_height" | "hba1c" | "resting_heart_rate" | "body_fat" | "sleep";
export type ScoringConfig = {
  version: string;
  state: "draft" | "frozen";
  activation: "simulation_only" | "official";
  approvalsComplete: boolean;
  weights: Record<MarkerKey, string>;
  activeMarkers: MarkerKey[];
  healthShare: string;
  improvementShare: string;
  progressMode: "protected" | "capped" | "original";
  progressGap: string;
  maintenanceCredit: string;
  /** Fewest active markers a participant needs to be ranked. Absent means every active marker. */
  minimumMarkers?: number;
  /** Markers a participant must have to be ranked. Absent means every active marker. */
  requiredMarkers?: MarkerKey[];
};

import { canonical, Decimal } from "@/domain/scoring/decimal";
import { markerOrder } from "./markers";


export function validateConfig(config: ScoringConfig): ScoringConfig {
  if (!config.version.trim()) throw new Error("configuration version is required");
  if (new Set(config.activeMarkers).size !== config.activeMarkers.length || config.activeMarkers.length === 0) throw new Error("active markers must be unique and non-empty");
  const unweighted = unweightedActiveMarker(config.weights, config.activeMarkers);
  if (unweighted) throw new Error(unweightedActiveMarkerMessage(unweighted));
  const weights = config.activeMarkers.map((marker) => new Decimal(config.weights[marker]));
  if (Decimal.sum(...weights).minus(100).abs().gt("0.000000001")) throw new Error("active weights must total 100");
  for (const marker of markerOrder) {
    if (!config.activeMarkers.includes(marker) && !new Decimal(config.weights[marker]).eq(0)) throw new Error("inactive marker weights must be zero");
  }
  if (!new Decimal(config.healthShare).plus(config.improvementShare).eq(100)) throw new Error("overall shares must total 100");
  if (new Decimal(config.progressGap).lte(0)) throw new Error("progress gap must be positive");
  if (new Decimal(config.maintenanceCredit).lt(0) || new Decimal(config.maintenanceCredit).gt(100)) throw new Error("maintenance credit must be bounded 0-100");
  if (config.minimumMarkers !== undefined && (!Number.isInteger(config.minimumMarkers) || config.minimumMarkers < 1 || config.minimumMarkers > config.activeMarkers.length)) throw new Error("minimum markers must be between 1 and the number of active markers");
  if (config.requiredMarkers?.some((marker) => !config.activeMarkers.includes(marker))) throw new Error("required markers must be active");
  if (config.activation === "official" && (!config.approvalsComplete || config.state !== "frozen")) throw new Error("official activation requires a frozen config and complete approval record");
  return config;
}

/**
 * The first active marker whose weight is not above 0. Such a config is rejected: a participant covering only
 * unweighted markers would leave weight sharing nothing to share.
 */
export function unweightedActiveMarker(weights: Record<MarkerKey, string>, activeMarkers: MarkerKey[]): MarkerKey | undefined {
  return activeMarkers.find((marker) => new Decimal(weights[marker]).lte(0));
}

export function unweightedActiveMarkerMessage(marker: MarkerKey): string {
  return `active marker ${marker} must have a positive weight; give it a weight above 0 or make it inactive`;
}

export function withoutBodyFat(config: ScoringConfig): ScoringConfig {
  const activeMarkers = config.activeMarkers.filter((marker) => marker !== "body_fat");
  return { ...config, activeMarkers, weights: { ...config.weights, body_fat: "0", ...shareWeights(config.weights, activeMarkers) } };
}

/** Rescales the given markers' weights so they total exactly 100, keeping their proportions. */
export function shareWeights(weights: Record<MarkerKey, string>, markers: MarkerKey[]): Partial<Record<MarkerKey, string>> {
  const originalTotal = Decimal.sum(...markers.map((marker) => new Decimal(weights[marker])));
  if (originalTotal.lte(0)) throw new Error("remaining marker weight must be positive");
  const shared: Partial<Record<MarkerKey, string>> = {};
  for (const marker of markers) shared[marker] = canonical(new Decimal(weights[marker]).div(originalTotal).times(100));
  const residualMarker = markers.at(-1)!;
  const otherTotal = Decimal.sum(0, ...markers.slice(0, -1).map((marker) => new Decimal(shared[marker]!)));
  shared[residualMarker] = canonical(new Decimal(100).minus(otherTotal));
  return shared;
}
