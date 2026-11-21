import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { and, eq, max } from "drizzle-orm";
import { z } from "zod";

import { requestCalculationInput } from "@/contracts/seasons";
import { calculationAsOf } from "@/domain/calculation/as-of";
import type { DueRun } from "@/domain/scheduling/whats-due";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { auditEvents, calculationRuns, jobs, scoringConfigs, seasons } from "@/server/db/schema";
import { env } from "@/server/env";
import { SeasonLifecycleError } from "./season-lifecycle";

export const CALCULATION_ENGINE_VERSION = "m6-goalposts";
/** The service identity recorded on everything the scheduled daily update does. */
export const DAILY_UPDATE_SERVICE = "daily-update";

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

type Requester = { actorId: string; correlationId: string } | { serviceIdentity: string; correlationId: string };
type Schedule = Pick<DueRun, "kind" | "dueOn" | "key">;

export async function requestSeasonCalculation(actorId: string, rawInput: z.input<typeof requestCalculationInput>, now = new Date()) {
  const input = requestCalculationInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "run_calculation");
  if (input.cutoffAt > now) throw new SeasonLifecycleError("invalid_cutoff");
  return queueCalculation({ groupId: input.groupId, seasonId: input.seasonId, cutoffAt: input.cutoffAt, requester: { actorId, correlationId: input.correlationId }, schedule: null });
}

/**
 * Queues a run the daily update decided is due. The run's idempotency key is the due run's key, so a trigger that
 * fires twice queues it once. Its input manifest records the schedule, which makes it publish itself on completion.
 */
export async function queueScheduledCalculation(due: DueRun, now = new Date()) {
  if (due.cutoffAt > now) throw new SeasonLifecycleError("invalid_cutoff");
  return queueCalculation({ groupId: due.groupId, seasonId: due.seasonId, cutoffAt: due.cutoffAt, requester: { serviceIdentity: DAILY_UPDATE_SERVICE, correlationId: randomUUID() }, schedule: { kind: due.kind, dueOn: due.dueOn, key: due.key } });
}

async function queueCalculation(input: { groupId: string; seasonId: string; cutoffAt: Date; requester: Requester; schedule: Schedule | null }) {
  return db.transaction(async (tx) => {
    const [season] = await tx.select({
      id: seasons.id, groupId: seasons.groupId, state: seasons.state, mode: seasons.mode,
      activatedAt: seasons.activatedAt, configId: seasons.configId,
      baselineStartsOn: seasons.baselineStartsOn, baselineEndsOn: seasons.baselineEndsOn,
      endsOn: seasons.endsOn,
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
      windows: { baseline: { startsOn: season.baselineStartsOn, endsOn: season.baselineEndsOn } },
      asOf: calculationAsOf({ cutoffAt: input.cutoffAt, seasonEndsOn: season.endsOn }),
      ...(input.schedule ? { schedule: { kind: input.schedule.kind, dueOn: input.schedule.dueOn } } : {}),
    };
    const inputHash = createHash("sha256").update(canonicalJson(manifest)).digest("hex");
    const idempotencyKey = input.schedule?.key ?? `season-calculation:${season.id}:${inputHash}`;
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
    const requester = "actorId" in input.requester ? { actorId: input.requester.actorId } : { serviceIdentity: input.requester.serviceIdentity };
    await tx.insert(auditEvents).values({ ...requester, action: "season.calculation_requested", entityType: "season", entityId: season.id, revision: Number(auditRevision?.value ?? 0) + 1, reason: input.schedule ? `scheduled_${input.schedule.kind}_update` : "calculation_requested", correlationId: input.requester.correlationId, metadata: { runId: created.id, inputHash, cutoffAt: input.cutoffAt.toISOString(), ...(input.schedule ? { schedule: input.schedule.kind, dueOn: input.schedule.dueOn } : {}) } });
    return { ...created, inputHash, idempotent: false as const };
  });
}
