import { tmpdir } from "node:os";
import { join } from "node:path";

// Synthetic-mode settings that match compose.yml, so test commands work without a shell-specific env prefix.
// Values already in the shell environment win; `forced` values always apply.
export function applyLocalTestEnv(options: {
  baseUrl: string;
  storageName: string;
  authSecret: string;
  extra?: Record<string, string>;
  forced?: Record<string, string>;
}) {
  const defaults: Record<string, string> = {
    DEPLOYMENT_ENVIRONMENT: "local",
    APP_BASE_URL: options.baseUrl,
    DATABASE_URL: "postgresql://health_app:local_app_only@localhost:5432/health_app",
    MIGRATION_DATABASE_URL: "postgresql://health_migrator:local_migrator_only@localhost:5432/health_app",
    BETTER_AUTH_URL: options.baseUrl,
    BETTER_AUTH_SECRET: options.authSecret,
    SMTP_HOST: "localhost",
    SMTP_PORT: "1025",
    SMTP_SECURE: "false",
    MAIL_FROM: "health@example.invalid",
    PRIVACY_NOTICE_VERSION: "draft-v0.1",
    PRIVATE_STORAGE_ROOT: join(tmpdir(), options.storageName, "evidence"),
    UPLOAD_MAX_BYTES: "10485760",
    OFFICIAL_ACTIVATION_ENABLED: "false",
    APP_DATA_MODE: "synthetic",
    LOG_LEVEL: "warn",
    ...options.extra,
  };
  for (const [key, value] of Object.entries(defaults)) process.env[key] ??= value;
  Object.assign(process.env, options.forced);
}
