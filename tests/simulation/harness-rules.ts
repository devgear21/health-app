// Draft scoring rules used as the Simulation baseline (values from docs/policy-register.md).
import { withoutBodyFat } from "@/domain/policies/config";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";

export type BaseRules = Record<string, unknown> & { activeMarkers: string[] };

export const draftRules = {
  activation: "simulation_only" as const,
  activationAllowed: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"] as Array<"vo2" | "waist_height" | "hba1c" | "resting_heart_rate" | "body_fat" | "sleep">,
  healthShare: "70",
  improvementShare: "30",
  progressMode: "protected" as "protected" | "capped" | "original",
  progressGap: "20",
  maintenanceCredit: "25",
  referenceVersion: "synthetic-ref-v1",
  lateEntryRule: "unranked" as const,
  evidencePolicy: { sleepMode: "duration-only" as "duration-only" | "combined" },
  evidenceRules: defaultEvidenceRules(),
  healthyBands: {
    vo2: { minimum: "80" }, waist_height: { minimum: "80" }, hba1c: { minimum: "80" },
    resting_heart_rate: { minimum: "80" }, body_fat: { minimum: "80" }, sleep: { minimum: "80" },
  },
};
export type Rules = typeof draftRules;

/** The five-marker comparison (OD-02): body fat dropped and its weight redistributed by the engine's own rule. */
export function fiveMarkerRules(rules: Rules): Rules {
  const reweighted = withoutBodyFat({ version: "five-marker", state: "draft", approvalsComplete: false, ...rules });
  return { ...rules, activeMarkers: reweighted.activeMarkers, weights: reweighted.weights as Rules["weights"] };
}
