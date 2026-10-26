import { describe, expect, it } from "vitest";
import { evaluateLaunchAudit } from "@/domain/deployment/launch-audit";
import { parseEnvironment } from "@/domain/deployment/environment";

const base = { DATABASE_URL: "postgresql://app:secret@localhost:5432/health", BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "a-secret-that-is-at-least-32-characters", SMTP_HOST: "localhost", SMTP_PORT: "1025", MAIL_FROM: "health@example.invalid", PRIVACY_NOTICE_VERSION: "draft-v0.1", PRIVATE_STORAGE_ROOT: "/tmp/health-app" };
describe("launch audit", () => {
  it("reports synthetic/local launch gates as blocked instead of implying readiness", () => {
    const result = evaluateLaunchAudit(parseEnvironment(base));
    expect(result).toMatchObject({ realDataPilotReady: false, officialCompetitionReady: false });
    expect(result.gates).toHaveLength(15);
    expect(result.gates.filter((gate) => gate.status === "blocked").map((gate) => gate.key)).toContain("retention_policy");
  });
  it("proves readiness only from the complete production attestation set", () => {
    const flags = ["TRUSTED_PROXY_CONFIGURED", "TRANSPORT_SECURITY_VERIFIED", "STORAGE_ENCRYPTION_VERIFIED", "BACKUP_RESTORE_VERIFIED", "INCIDENT_RESPONSE_VERIFIED", "LEGAL_READINESS_VERIFIED", "RETENTION_POLICY_VERIFIED", "PROCESSOR_AGREEMENTS_VERIFIED", "OPERATIONAL_OWNERS_VERIFIED", "PRIVACY_NOTICE_APPROVED", "CLINICAL_REVIEW_VERIFIED", "LIVE_PARITY_VERIFIED", "POLICY_APPROVALS_VERIFIED", "OFFICIAL_ACTIVATION_ENABLED"];
    const env = parseEnvironment({ ...base, ...Object.fromEntries(flags.map((key) => [key, "true"])), RETENTION_POLICY_VERSION: "approved-v1", NODE_ENV: "production", DEPLOYMENT_ENVIRONMENT: "production", APP_DATA_MODE: "real", BETTER_AUTH_URL: "https://health.example.invalid", DATABASE_URL: "postgresql://app:secret@db.example.invalid:5432/health?sslmode=verify-full", PRIVATE_STORAGE_ROOT: "/var/lib/health-app/evidence" });
    expect(evaluateLaunchAudit(env)).toMatchObject({ realDataPilotReady: true, officialCompetitionReady: true });
  });
});
