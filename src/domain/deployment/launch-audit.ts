import type { Environment } from "./environment";

export const launchGateKeys = ["production_deployment", "real_data_mode", "legal_readiness", "approved_privacy_notice", "retention_policy", "processor_agreements", "operational_owners", "incident_response", "transport_security", "storage_encryption", "backup_restore_drill", "clinical_review", "live_sheet_parity", "policy_approvals", "official_activation_switch"] as const;
export type LaunchGateKey = typeof launchGateKeys[number];
export type LaunchGate = { key: LaunchGateKey; status: "verified" | "blocked"; phase: "real_data_pilot" | "official_competition" };

export function evaluateLaunchAudit(env: Environment): { realDataPilotReady: boolean; officialCompetitionReady: boolean; gates: LaunchGate[] } {
  const values: Record<LaunchGateKey, boolean> = {
    production_deployment: env.DEPLOYMENT_ENVIRONMENT === "production", real_data_mode: env.APP_DATA_MODE === "real", legal_readiness: env.LEGAL_READINESS_VERIFIED,
    approved_privacy_notice: env.PRIVACY_NOTICE_APPROVED, retention_policy: env.RETENTION_POLICY_VERIFIED, processor_agreements: env.PROCESSOR_AGREEMENTS_VERIFIED,
    operational_owners: env.OPERATIONAL_OWNERS_VERIFIED, incident_response: env.INCIDENT_RESPONSE_VERIFIED, transport_security: env.TRANSPORT_SECURITY_VERIFIED,
    storage_encryption: env.STORAGE_ENCRYPTION_VERIFIED, backup_restore_drill: env.BACKUP_RESTORE_VERIFIED, clinical_review: env.CLINICAL_REVIEW_VERIFIED,
    live_sheet_parity: env.LIVE_PARITY_VERIFIED, policy_approvals: env.POLICY_APPROVALS_VERIFIED, official_activation_switch: env.OFFICIAL_ACTIVATION_ENABLED,
  };
  const pilotKeys = launchGateKeys.slice(0, 11) as readonly LaunchGateKey[];
  const gates = launchGateKeys.map((key): LaunchGate => ({ key, status: values[key] ? "verified" : "blocked", phase: pilotKeys.includes(key) ? "real_data_pilot" : "official_competition" }));
  const realDataPilotReady = gates.filter((gate) => gate.phase === "real_data_pilot").every((gate) => gate.status === "verified");
  return { realDataPilotReady, officialCompetitionReady: realDataPilotReady && gates.every((gate) => gate.status === "verified"), gates };
}
