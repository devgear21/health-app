import path from "node:path";

import { z } from "zod";

// Production runs on Linux, so storage paths are judged as POSIX paths whatever the host platform.
const temporaryDirectories = ["/tmp", "/var/tmp", "/dev/shm"];

function isAbsoluteNonTemporaryPath(storagePath: string) {
  if (!path.posix.isAbsolute(storagePath)) return false;
  const resolved = path.posix.resolve(storagePath);
  return !temporaryDirectories.some((directory) => resolved === directory || resolved.startsWith(`${directory}/`));
}

const optionalText = z.string().optional().transform((value) => value?.trim() || undefined);
const booleanFlag = z.enum(["true", "false"]).default("false").transform((value) => value === "true");

export const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DEPLOYMENT_ENVIRONMENT: z.enum(["local", "production"]).default("local"),
  APP_DATA_MODE: z.enum(["synthetic", "real"]).default("synthetic"),
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_URL: z.string().url(),
  // Extra comma-separated origins (e.g. a tunnel address) that may sign in alongside BETTER_AUTH_URL.
  TRUSTED_ORIGINS: z.string().default("").transform((value, context) => value.split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    try {
      return new URL(entry).origin;
    } catch {
      context.addIssue({ code: "custom", message: `TRUSTED_ORIGINS entry is not a URL: ${entry}` });
      return z.NEVER;
    }
  })),
  BETTER_AUTH_SECRET: z.string().min(32),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive().max(65_535),
  SMTP_SECURE: booleanFlag,
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().min(3),
  PRIVACY_NOTICE_VERSION: z.string().min(1),
  PRIVATE_STORAGE_ROOT: z.string().min(1),
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().max(50 * 1024 * 1024).default(10 * 1024 * 1024),
  OFFICIAL_ACTIVATION_ENABLED: booleanFlag,
  TRUSTED_PROXY_CONFIGURED: booleanFlag,
  TRANSPORT_SECURITY_VERIFIED: booleanFlag,
  STORAGE_ENCRYPTION_VERIFIED: booleanFlag,
  BACKUP_RESTORE_VERIFIED: booleanFlag,
  INCIDENT_RESPONSE_VERIFIED: booleanFlag,
  LEGAL_READINESS_VERIFIED: booleanFlag,
  RETENTION_POLICY_VERIFIED: booleanFlag,
  RETENTION_POLICY_VERSION: z.string().min(1).optional(),
  PROCESSOR_AGREEMENTS_VERIFIED: booleanFlag,
  OPERATIONAL_OWNERS_VERIFIED: booleanFlag,
  PRIVACY_NOTICE_APPROVED: booleanFlag,
  CLINICAL_REVIEW_VERIFIED: booleanFlag,
  LIVE_PARITY_VERIFIED: booleanFlag,
  POLICY_APPROVALS_VERIFIED: booleanFlag,
  // Base64 AES-256 key that seals wearable OAuth tokens at rest (ADR 0006).
  WEARABLE_TOKEN_KEY: z.string().optional().transform((value) => value || undefined).refine((value) => value === undefined || Buffer.from(value, "base64").length === 32, "WEARABLE_TOKEN_KEY must be 32 bytes, base64-encoded"),
  WHOOP_ENABLED: booleanFlag,
  // The owner's WHOOP developer app (scripts/setup-whoop.sh). Required once WHOOP_ENABLED is on.
  WHOOP_CLIENT_ID: optionalText,
  WHOOP_CLIENT_SECRET: optionalText,
  WHOOP_REDIRECT_URI: optionalText.pipe(z.string().url().optional()),
  APPLE_INGEST_ENABLED: booleanFlag,
}).superRefine((value, context) => {
  if (Boolean(value.SMTP_USER) !== Boolean(value.SMTP_PASSWORD)) context.addIssue({ code: "custom", message: "SMTP_USER and SMTP_PASSWORD must be provided together" });
  if (value.DEPLOYMENT_ENVIRONMENT === "production") {
    if (new URL(value.BETTER_AUTH_URL).protocol !== "https:") context.addIssue({ code: "custom", path: ["BETTER_AUTH_URL"], message: "Production authentication URL must use HTTPS" });
    if (!new Set(["require", "verify-ca", "verify-full"]).has(new URL(value.DATABASE_URL).searchParams.get("sslmode") ?? "")) context.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "Production database URL must require TLS" });
    if (!isAbsoluteNonTemporaryPath(value.PRIVATE_STORAGE_ROOT)) context.addIssue({ code: "custom", path: ["PRIVATE_STORAGE_ROOT"], message: "Production private storage must be an absolute non-temporary path" });
    for (const key of ["TRUSTED_PROXY_CONFIGURED", "TRANSPORT_SECURITY_VERIFIED", "STORAGE_ENCRYPTION_VERIFIED", "BACKUP_RESTORE_VERIFIED"] as const) {
      if (!value[key]) context.addIssue({ code: "custom", path: [key], message: `${key} must be verified in production` });
    }
  }
  if (value.APP_DATA_MODE === "real") {
    for (const key of ["LEGAL_READINESS_VERIFIED", "INCIDENT_RESPONSE_VERIFIED", "TRANSPORT_SECURITY_VERIFIED", "STORAGE_ENCRYPTION_VERIFIED", "BACKUP_RESTORE_VERIFIED", "RETENTION_POLICY_VERIFIED", "PROCESSOR_AGREEMENTS_VERIFIED", "OPERATIONAL_OWNERS_VERIFIED", "PRIVACY_NOTICE_APPROVED"] as const) {
      if (!value[key]) context.addIssue({ code: "custom", path: [key], message: `${key} is required before real-person data mode` });
    }
  }
  if (value.OFFICIAL_ACTIVATION_ENABLED && value.APP_DATA_MODE !== "real") context.addIssue({ code: "custom", path: ["OFFICIAL_ACTIVATION_ENABLED"], message: "Official activation requires real data mode and its launch gates" });
  if (value.OFFICIAL_ACTIVATION_ENABLED) {
    for (const key of ["CLINICAL_REVIEW_VERIFIED", "LIVE_PARITY_VERIFIED", "POLICY_APPROVALS_VERIFIED"] as const) {
      if (!value[key]) context.addIssue({ code: "custom", path: [key], message: `${key} is required before official activation` });
    }
  }
  if (value.WHOOP_ENABLED && !value.WEARABLE_TOKEN_KEY) context.addIssue({ code: "custom", path: ["WEARABLE_TOKEN_KEY"], message: "WHOOP_ENABLED needs WEARABLE_TOKEN_KEY to seal its tokens" });
  if (value.WHOOP_ENABLED) {
    for (const key of ["WHOOP_CLIENT_ID", "WHOOP_CLIENT_SECRET", "WHOOP_REDIRECT_URI"] as const) {
      if (!value[key]) context.addIssue({ code: "custom", path: [key], message: `WHOOP_ENABLED needs ${key} (run scripts/setup-whoop.sh)` });
    }
  }
  if (value.RETENTION_POLICY_VERIFIED && !value.RETENTION_POLICY_VERSION) context.addIssue({ code: "custom", path: ["RETENTION_POLICY_VERSION"], message: "A verified retention policy requires an exact version" });
});

export type Environment = z.infer<typeof environmentSchema>;
export function parseEnvironment(input: Record<string, string | undefined>): Environment {
  return environmentSchema.parse(input);
}
