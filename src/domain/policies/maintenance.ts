import { Decimal } from "@/domain/scoring/decimal";

export type HealthyBand = {
  minimum?: string;
  maximum?: string;
  minimumInclusive?: boolean;
  maximumInclusive?: boolean;
};

export type MaintenanceEvidence = {
  baselineValue: string;
  currentValue: string;
  baselineEligible: boolean;
  currentEligible: boolean;
  comparable: boolean;
};

export type MaintenanceDecision = {
  eligible: boolean;
  reason: "healthy_band_maintained" | "baseline_ineligible" | "current_ineligible" | "not_comparable" | "baseline_outside_healthy_band" | "current_outside_healthy_band";
};

function inside(value: string, band: HealthyBand): boolean {
  const candidate = new Decimal(value);
  if (band.minimum !== undefined) {
    const minimum = new Decimal(band.minimum);
    if (band.minimumInclusive === false ? candidate.lte(minimum) : candidate.lt(minimum)) return false;
  }
  if (band.maximum !== undefined) {
    const maximum = new Decimal(band.maximum);
    if (band.maximumInclusive === false ? candidate.gte(maximum) : candidate.gt(maximum)) return false;
  }
  return true;
}

export function evaluateMaintenance(evidence: MaintenanceEvidence, band: HealthyBand): MaintenanceDecision {
  if (band.minimum === undefined && band.maximum === undefined) throw new Error("healthy band requires at least one bound");
  if (band.minimum !== undefined && band.maximum !== undefined && new Decimal(band.minimum).gt(band.maximum)) throw new Error("healthy band minimum cannot exceed maximum");
  if (!evidence.baselineEligible) return { eligible: false, reason: "baseline_ineligible" };
  if (!evidence.currentEligible) return { eligible: false, reason: "current_ineligible" };
  if (!evidence.comparable) return { eligible: false, reason: "not_comparable" };
  if (!inside(evidence.baselineValue, band)) return { eligible: false, reason: "baseline_outside_healthy_band" };
  if (!inside(evidence.currentValue, band)) return { eligible: false, reason: "current_outside_healthy_band" };
  return { eligible: true, reason: "healthy_band_maintained" };
}
