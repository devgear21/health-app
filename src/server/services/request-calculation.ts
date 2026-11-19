import "server-only";

import { createHash } from "node:crypto";

import { and, eq, max } from "drizzle-orm";
import { z } from "zod";

import { requestCalculationInput } from "@/contracts/seasons";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { auditEvents, calculationRuns, jobs, scoringConfigs, seasons } from "@/server/db/schema";
import { env } from "@/server/env";
import { SeasonLifecycleError } from "./season-lifecycle";

export const CALCULATION_ENGINE_VERSION = "m6-goalposts";

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

export async function requestSeasonCalculation(actorId: string, rawInput: z.input<typeof requestCalculationInput>, now = new Date()) {
  const input = requestCalculationInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "run_calculation");
  if (input.cutoffAt > now) throw new SeasonLifecycleError("invalid_cutoff");

  return db.transaction(async (tx) => {
    const [season] = await tx.select({
      id: seasons.id, groupId: seasons.groupId, state: seasons.state, mode: seasons.mode,
      activatedAt: seasons.activatedAt, configId: seasons.configId,
      baselineStartsOn: seasons.baselineStartsOn, baselineEndsOn: seasons.baselineEndsOn,
      endpointStartsOn: seasons.endpointStartsOn, endpointEndsOn: seasons.endpointEndsOn,
      configVersion: scoringConfigs.version, configState: scoringConfigs.state,
      configHash: scoringConfigs.contentHash, rules: scoringConfigs.rules,
    }).from(seasons).innerJoin(scoringConfigs, eq(scoringConfigs.id, seasons.configId))
      .where(and(eq(seasons.id, input.seasonId), eq(seasons.groupId, input.groupId))).for("update").limit(1);
    if (!season) throw new SeasonLifecycleError("not_found");
    if (season.state !== "active" && season.state !== "ended") throw new SeasonLifecycleError("not_active");
    if (season.configState !== "frozen") throw new SeasonLifecycleError("not_frozen");
    if (season.mode === "official" && !env.OFFICIAL_ACTIVATION_ENABLED) throw new SeasonLifecycleError("official_activation_disabled");
    if (!season.activatedAt || input.cutoffAt < season.activatedAt) throw new SeasonLifecycleError("invalid_cutoff");

    const rules = season.rules as { referenceVersion?: unknown };
    if (typeof rules.referenceVersion !== "string" || !rules.referenceVersion) throw new Error("Frozen configuration has no reference version");
    const manifest = {
      seasonId: season.id,
      groupId: season.groupId,
      cutoffAt: input.cutoffAt.toISOString(),
      configId: season.configId,
      configVersion: season.configVersion,
      configHash: season.configHash,
      referenceVersion: rules.referenceVersion,
      engineVersion: CALCULATION_ENGINE_VERSION,
      windows: {
        baseline: { startsOn: season.baselineStartsOn, endsOn: season.baselineEndsOn },
        endpoint: { startsOn: season.endpointStartsOn, endsOn: season.endpointEndsOn },
      },
    };
    const inputHash = createHash("sha256").update(canonicalJson(manifest)).digest("hex");
    const idempotencyKey = `season-calculation:${season.id}:${inputHash}`;
    const [created] = await tx.insert(calculationRuns).values({
      seasonId: season.id, inputManifest: manifest, inputHash, configVersion: season.configVersion,
      referenceVersion: rules.referenceVersion, engineVersion: CALCULATION_ENGINE_VERSION,
      cutoffAt: input.cutoffAt, idempotencyKey,
    }).onConflictDoNothing({ target: calculationRuns.idempotencyKey }).returning({ id: calculationRuns.id, state: calculationRuns.state, createdAt: calculationRuns.createdAt });

    if (!created) {
      const [existing] = await tx.select({ id: calculationRuns.id, state: calculationRuns.state, createdAt: calculationRuns.createdAt })
        .from(calculationRuns).where(eq(calculationRuns.idempotencyKey, idempotencyKey)).limit(1);
      if (!existing) throw new Error("Calculation idempotency conflict without existing run");
      return { ...existing, inputHash, idempotent: true as const };
    }

    await tx.insert(jobs).values({ type: "season_calculation", payload: { runId: created.id }, deduplicationKey: `season-calculation-run:${created.id}` });
    const [auditRevision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(eq(auditEvents.entityType, "season"), eq(auditEvents.entityId, season.id)));
    await tx.insert(auditEvents).values({ actorId, action: "season.calculation_requested", entityType: "season", entityId: season.id, revision: Number(auditRevision?.value ?? 0) + 1, reason: "calculation_requested", correlationId: input.correlationId, metadata: { runId: created.id, inputHash, cutoffAt: input.cutoffAt.toISOString() } });
    return { ...created, inputHash, idempotent: false as const };
  });
}
