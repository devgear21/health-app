import { describe, expect, it } from "vitest";

import { parseEnvironment } from "@/domain/deployment/environment";

const base = {
  DATABASE_URL: "postgresql://app:secret@db.example/health?sslmode=verify-full",
  BETTER_AUTH_URL: "https://health.example",
  BETTER_AUTH_SECRET: "a-secure-random-secret-with-more-than-32-characters",
  SMTP_HOST: "smtp.example",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  MAIL_FROM: "health@example.invalid",
  PRIVACY_NOTICE_VERSION: "approved-v1",
  PRIVATE_STORAGE_ROOT: "/var/lib/health-app/evidence",
};

const production = { ...base, NODE_ENV: "production", DEPLOYMENT_ENVIRONMENT: "production", TRUSTED_PROXY_CONFIGURED: "true", TRANSPORT_SECURITY_VERIFIED: "true", STORAGE_ENCRYPTION_VERIFIED: "true", BACKUP_RESTORE_VERIFIED: "true" };

describe("deployment environment gates", () => {
  it("allows synthetic development without claiming production verification", () => {
    expect(parseEnvironment({ ...base, NODE_ENV: "development" })).toMatchObject({ APP_DATA_MODE: "synthetic", OFFICIAL_ACTIVATION_ENABLED: false, STORAGE_ENCRYPTION_VERIFIED: false });
  });

  it("reads extra trusted sign-in origins as bare origins and rejects non-URLs", () => {
    expect(parseEnvironment(base).TRUSTED_ORIGINS).toEqual([]);
    expect(parseEnvironment({ ...base, TRUSTED_ORIGINS: " https://tunnel.example/, http://localhost:3000 " }).TRUSTED_ORIGINS)
      .toEqual(["https://tunnel.example", "http://localhost:3000"]);
    expect(() => parseEnvironment({ ...base, TRUSTED_ORIGINS: "not a url" })).toThrowError(/TRUSTED_ORIGINS entry is not a URL/);
  });

  it("keeps wearable providers off by default and needs a 32-byte token key and the WHOOP app settings before WHOOP is switched on", () => {
    expect(parseEnvironment(base)).toMatchObject({ WHOOP_ENABLED: false, APPLE_INGEST_ENABLED: false });
    expect(parseEnvironment({ ...base, WEARABLE_TOKEN_KEY: "" }).WEARABLE_TOKEN_KEY).toBeUndefined();
    expect(() => parseEnvironment({ ...base, WHOOP_ENABLED: "true" })).toThrowError(/WEARABLE_TOKEN_KEY/);
    expect(() => parseEnvironment({ ...base, WEARABLE_TOKEN_KEY: Buffer.alloc(16).toString("base64") })).toThrowError(/WEARABLE_TOKEN_KEY/);
    const key = Buffer.alloc(32, 7).toString("base64");
    const whoopApp = { WHOOP_CLIENT_ID: "client", WHOOP_CLIENT_SECRET: "secret", WHOOP_REDIRECT_URI: "https://health.example/api/integrations/whoop/callback" };
    expect(parseEnvironment({ ...base, ...whoopApp, WHOOP_ENABLED: "true", WEARABLE_TOKEN_KEY: key })).toMatchObject({ WHOOP_ENABLED: true, WEARABLE_TOKEN_KEY: key, ...whoopApp });
    for (const missing of Object.keys(whoopApp)) {
      expect(() => parseEnvironment({ ...base, ...whoopApp, [missing]: "", WHOOP_ENABLED: "true", WEARABLE_TOKEN_KEY: key })).toThrowError(new RegExp(missing));
    }
    expect(() => parseEnvironment({ ...base, ...whoopApp, WHOOP_REDIRECT_URI: "not a url" })).toThrowError(/WHOOP_REDIRECT_URI/);
    expect(parseEnvironment({ ...base, APPLE_INGEST_ENABLED: "true" }).APPLE_INGEST_ENABLED).toBe(true);
  });

  it("fails closed when production transport, proxy, storage or backup verification is absent", () => {
    expect(() => parseEnvironment({ ...base, NODE_ENV: "production", DEPLOYMENT_ENVIRONMENT: "production", BETTER_AUTH_URL: "http://health.example", PRIVATE_STORAGE_ROOT: "/tmp/evidence" }))
      .toThrowError(/Production authentication URL must use HTTPS|must be verified in production/);
  });

  it("accepts a verified synthetic production deployment", () => {
    expect(parseEnvironment(production)).toMatchObject({ NODE_ENV: "production", DEPLOYMENT_ENVIRONMENT: "production", APP_DATA_MODE: "synthetic" });
  });

  it("refuses temporary directories as production private storage and accepts other absolute paths", () => {
    for (const root of ["/tmp", "/tmp/", "/tmp/x", "/tmp/../tmp/x", "/var/tmp", "/var/tmp/evidence", "/dev/shm", "/dev/shm/evidence", "relative/evidence"]) {
      expect(() => parseEnvironment({ ...production, PRIVATE_STORAGE_ROOT: root }), root).toThrowError(/absolute non-temporary path/);
    }
    for (const root of ["/var/lib/health-app/evidence", "/tmpfiles/evidence", "/srv/tmp"]) {
      expect(parseEnvironment({ ...production, PRIVATE_STORAGE_ROOT: root }).PRIVATE_STORAGE_ROOT, root).toBe(root);
    }
  });

  it("requires the complete legal/operational set for real data and prevents synthetic official mode", () => {
    const infrastructure = { ...base, DEPLOYMENT_ENVIRONMENT: "production", TRUSTED_PROXY_CONFIGURED: "true", TRANSPORT_SECURITY_VERIFIED: "true", STORAGE_ENCRYPTION_VERIFIED: "true", BACKUP_RESTORE_VERIFIED: "true" };
    expect(() => parseEnvironment({ ...infrastructure, APP_DATA_MODE: "real" })).toThrowError(/LEGAL_READINESS_VERIFIED/);
    expect(() => parseEnvironment({ ...infrastructure, OFFICIAL_ACTIVATION_ENABLED: "true" })).toThrowError(/Official activation requires real data mode/);
    expect(parseEnvironment({ ...infrastructure, APP_DATA_MODE: "real", LEGAL_READINESS_VERIFIED: "true", INCIDENT_RESPONSE_VERIFIED: "true", RETENTION_POLICY_VERIFIED: "true", RETENTION_POLICY_VERSION: "approved-v1", PROCESSOR_AGREEMENTS_VERIFIED: "true", OPERATIONAL_OWNERS_VERIFIED: "true", PRIVACY_NOTICE_APPROVED: "true", CLINICAL_REVIEW_VERIFIED: "true", LIVE_PARITY_VERIFIED: "true", POLICY_APPROVALS_VERIFIED: "true", OFFICIAL_ACTIVATION_ENABLED: "true" }))
      .toMatchObject({ APP_DATA_MODE: "real", OFFICIAL_ACTIVATION_ENABLED: true });
  });
});
