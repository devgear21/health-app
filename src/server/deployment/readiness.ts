import "server-only";

import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";

import { sql } from "drizzle-orm";

import { db } from "@/server/db";
import { env } from "@/server/env";

export type ReadinessResult = {
  ready: boolean;
  checks: { database: "ready" | "unavailable"; privateStorage: "ready" | "unavailable"; deploymentGates: "ready" | "unverified" };
};

function deploymentGatesReady(): boolean {
  if (env.DEPLOYMENT_ENVIRONMENT !== "production") return true;
  return env.TRUSTED_PROXY_CONFIGURED && env.TRANSPORT_SECURITY_VERIFIED && env.STORAGE_ENCRYPTION_VERIFIED && env.BACKUP_RESTORE_VERIFIED &&
    (env.APP_DATA_MODE === "synthetic" || (env.LEGAL_READINESS_VERIFIED && env.INCIDENT_RESPONSE_VERIFIED));
}

export async function checkReadiness(): Promise<ReadinessResult> {
  let database: ReadinessResult["checks"]["database"] = "unavailable";
  let privateStorage: ReadinessResult["checks"]["privateStorage"] = "unavailable";
  try {
    await db.execute(sql`select 1 as ready`);
    database = "ready";
  } catch {
    database = "unavailable";
  }
  try {
    const storage = await stat(env.PRIVATE_STORAGE_ROOT);
    if (storage.isDirectory()) {
      await access(env.PRIVATE_STORAGE_ROOT, constants.R_OK | constants.W_OK | constants.X_OK);
      privateStorage = "ready";
    }
  } catch {
    privateStorage = "unavailable";
  }
  const deploymentGates = deploymentGatesReady() ? "ready" : "unverified";
  return { ready: database === "ready" && privateStorage === "ready" && deploymentGates === "ready", checks: { database, privateStorage, deploymentGates } };
}
