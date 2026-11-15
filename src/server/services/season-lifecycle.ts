import "server-only";

import { createHash } from "node:crypto";

import { and, eq, inArray, isNull, max } from "drizzle-orm";
import { z } from "zod";

import { activateSeasonInput, approveScoringConfigInput, createScoringConfigInput, createSeasonInput, endSeasonInput, freezeScoringConfigInput, scoringRulesInput } from "@/contracts/seasons";
import { validateConfig } from "@/domain/policies/config";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { AccessError } from "@/server/auth/session-authorization";
import { db } from "@/server/db";
import { auditEvents, memberships, roleGrants, scoringConfigs, seasons } from "@/server/db/schema";
import { env } from "@/server/env";

type Approval = { actorId: string; role: "product_owner"; reason: string; approvedAt: string };

export class SeasonLifecycleError extends Error {
  constructor(readonly code: "not_found" | "not_draft" | "not_active" | "not_frozen" | "official_activation_disabled" | "approval_required" | "invalid_windows" | "invalid_cutoff" | "active_season_exists") {
    super(code);
    this.name = "SeasonLifecycleError";
  }
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

function contentHash(version: string, rules: unknown, rationale: string): string {
  return createHash("sha256").update(canonicalJson({ version, rules, rationale })).digest("hex");
}

function asDomainConfig(version: string, state: "draft" | "frozen", rules: z.infer<typeof scoringRulesInput>, approvalsComplete: boolean) {
  return validateConfig({
    version,
    state,
    activation: state === "draft" ? "simulation_only" : rules.activation,
    approvalsComplete,
    weights: rules.weights,
    activeMarkers: rules.activeMarkers,
    minimumMarkers: rules.minimumMarkers,
    requiredMarkers: rules.requiredMarkers,
    healthShare: rules.healthShare,
    improvementShare: rules.improvementShare,
    progressMode: rules.progressMode,
    progressGap: rules.progressGap,
    maintenanceCredit: rules.maintenanceCredit,
  });
}

async function lockManager(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], actorId: string, groupId: string, roles: Array<"competition_admin" | "product_owner">) {
  const [membership] = await tx.select({ status: memberships.status }).from(memberships).where(and(eq(memberships.groupId, groupId), eq(memberships.userId, actorId))).for("update").limit(1);
  const [grant] = await tx.select({ id: roleGrants.id }).from(roleGrants).where(and(eq(roleGrants.groupId, groupId), eq(roleGrants.userId, actorId), inArray(roleGrants.role, roles), isNull(roleGrants.revokedAt))).for("update").limit(1);
  if (membership?.status !== "active" || !grant) throw new AccessError("forbidden");
}

export async function createScoringConfig(actorId: string, rawInput: z.input<typeof createScoringConfigInput>) {
  const input = createScoringConfigInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_configuration");
  asDomainConfig(input.version, "draft", input.rules, false);
  return db.transaction(async (tx) => {
    await lockManager(tx, actorId, input.groupId, ["competition_admin", "product_owner"]);
    const hash = contentHash(input.version, input.rules, input.rationale);
    const [created] = await tx.insert(scoringConfigs).values({ groupId: input.groupId, version: input.version, rules: input.rules, rationale: input.rationale, contentHash: hash })
      .returning({ id: scoringConfigs.id, createdAt: scoringConfigs.createdAt });
    if (!created) throw new Error("Scoring config insert returned no row");
    await tx.insert(auditEvents).values({ actorId, action: "scoring_config.created", entityType: "scoring_config", entityId: created.id, revision: 1, reason: input.rationale, correlationId: input.correlationId, metadata: { groupId: input.groupId, version: input.version, contentHash: hash } });
    return { ...created, version: input.version, state: "draft" as const, contentHash: hash };
  });
}

export async function approveScoringConfig(actorId: string, rawInput: z.input<typeof approveScoringConfigInput>, now = new Date()) {
  const input = approveScoringConfigInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "approve_policy");
  return db.transaction(async (tx) => {
    await lockManager(tx, actorId, input.groupId, ["product_owner"]);
    const [config] = await tx.select().from(scoringConfigs).where(and(eq(scoringConfigs.id, input.configId), eq(scoringConfigs.groupId, input.groupId))).for("update").limit(1);
    if (!config) throw new SeasonLifecycleError("not_found");
    if (config.state !== "draft") throw new SeasonLifecycleError("not_draft");
    const approvals = Array.isArray(config.approvals) ? config.approvals as Approval[] : [];
    const withoutActor = approvals.filter((approval) => approval.actorId !== actorId || approval.role !== "product_owner");
    const next = [...withoutActor, { actorId, role: "product_owner" as const, reason: input.reason, approvedAt: now.toISOString() }];
    await tx.update(scoringConfigs).set({ approvals: next }).where(eq(scoringConfigs.id, config.id));
    const [auditRevision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(eq(auditEvents.entityType, "scoring_config"), eq(auditEvents.entityId, config.id)));
    await tx.insert(auditEvents).values({ actorId, action: "scoring_config.approved", entityType: "scoring_config", entityId: config.id, revision: Number(auditRevision?.value ?? 0) + 1, reason: input.reason, correlationId: input.correlationId, metadata: { groupId: input.groupId, version: config.version, role: "product_owner" } });
    return { id: config.id, approvals: next };
  });
}

export async function freezeScoringConfig(actorId: string, rawInput: z.input<typeof freezeScoringConfigInput>, now = new Date()) {
  const input = freezeScoringConfigInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_configuration");
  return db.transaction(async (tx) => {
    await lockManager(tx, actorId, input.groupId, ["competition_admin", "product_owner"]);
    const [config] = await tx.select().from(scoringConfigs).where(and(eq(scoringConfigs.id, input.configId), eq(scoringConfigs.groupId, input.groupId))).for("update").limit(1);
    if (!config) throw new SeasonLifecycleError("not_found");
    if (config.state !== "draft") throw new SeasonLifecycleError("not_draft");
    const rules = scoringRulesInput.parse(config.rules);
    const approvals = Array.isArray(config.approvals) ? config.approvals as Approval[] : [];
    const approved = approvals.some((approval) => approval.role === "product_owner");
    if (rules.activation === "official") {
      if (!env.OFFICIAL_ACTIVATION_ENABLED || !rules.activationAllowed) throw new SeasonLifecycleError("official_activation_disabled");
      if (!approved) throw new SeasonLifecycleError("approval_required");
    }
    asDomainConfig(config.version, "frozen", rules, approved);
    await tx.update(scoringConfigs).set({ state: "frozen", frozenAt: now, effectiveFrom: input.effectiveFrom }).where(eq(scoringConfigs.id, config.id));
    const [auditRevision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(eq(auditEvents.entityType, "scoring_config"), eq(auditEvents.entityId, config.id)));
    await tx.insert(auditEvents).values({ actorId, action: "scoring_config.frozen", entityType: "scoring_config", entityId: config.id, revision: Number(auditRevision?.value ?? 0) + 1, reason: input.reason, correlationId: input.correlationId, metadata: { groupId: input.groupId, version: config.version, contentHash: config.contentHash, effectiveFrom: input.effectiveFrom.toISOString() } });
    return { id: config.id, state: "frozen" as const, frozenAt: now, effectiveFrom: input.effectiveFrom };
  });
}

function validateWindows(input: z.infer<typeof createSeasonInput>) {
  const starts = new Date(`${input.startsOn}T00:00:00Z`);
  const ends = new Date(`${input.endsOn}T00:00:00Z`);
  const baselineStarts = new Date(`${input.baselineStartsOn}T00:00:00Z`);
  const baselineEnds = new Date(`${input.baselineEndsOn}T00:00:00Z`);
  const endpointStarts = new Date(`${input.endpointStartsOn}T00:00:00Z`);
  const endpointEnds = new Date(`${input.endpointEndsOn}T00:00:00Z`);
  if (!(starts < ends && baselineStarts >= starts && baselineEnds >= baselineStarts && endpointStarts > baselineEnds && endpointEnds >= endpointStarts && endpointEnds <= ends)) throw new SeasonLifecycleError("invalid_windows");
}

export async function createSeason(actorId: string, rawInput: z.input<typeof createSeasonInput>) {
  const input = createSeasonInput.parse(rawInput); validateWindows(input);
  await requireActorGroupAction(actorId, input.groupId, "manage_configuration");
  return db.transaction(async (tx) => {
    await lockManager(tx, actorId, input.groupId, ["competition_admin", "product_owner"]);
    const [config] = await tx.select({ id: scoringConfigs.id, state: scoringConfigs.state, rules: scoringConfigs.rules, version: scoringConfigs.version }).from(scoringConfigs).where(and(eq(scoringConfigs.id, input.configId), eq(scoringConfigs.groupId, input.groupId))).limit(1);
    if (!config) throw new SeasonLifecycleError("not_found");
    if (config.state !== "frozen") throw new SeasonLifecycleError("not_frozen");
    const rules = scoringRulesInput.parse(config.rules);
    const mode = rules.activation === "official" ? "official" : "simulation";
    if (mode === "official" && !env.OFFICIAL_ACTIVATION_ENABLED) throw new SeasonLifecycleError("official_activation_disabled");
    const [created] = await tx.insert(seasons).values({ groupId: input.groupId, configId: config.id, name: input.name, mode, startsOn: input.startsOn, endsOn: input.endsOn, baselineStartsOn: input.baselineStartsOn, baselineEndsOn: input.baselineEndsOn, endpointStartsOn: input.endpointStartsOn, endpointEndsOn: input.endpointEndsOn }).returning({ id: seasons.id, createdAt: seasons.createdAt });
    if (!created) throw new Error("Season insert returned no row");
    await tx.insert(auditEvents).values({ actorId, action: "season.created", entityType: "season", entityId: created.id, revision: 1, reason: "season_draft_created", correlationId: input.correlationId, metadata: { groupId: input.groupId, configId: config.id, configVersion: config.version, mode } });
    return { ...created, state: "draft" as const, mode };
  });
}

export async function activateSeason(actorId: string, rawInput: z.input<typeof activateSeasonInput>, now = new Date()) {
  const input = activateSeasonInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_configuration");
  return db.transaction(async (tx) => {
    await lockManager(tx, actorId, input.groupId, ["competition_admin", "product_owner"]);
    const [season] = await tx.select().from(seasons).where(and(eq(seasons.id, input.seasonId), eq(seasons.groupId, input.groupId))).for("update").limit(1);
    if (!season) throw new SeasonLifecycleError("not_found");
    if (season.state !== "draft") throw new SeasonLifecycleError("not_draft");
    if (season.mode === "official" && !env.OFFICIAL_ACTIVATION_ENABLED) throw new SeasonLifecycleError("official_activation_disabled");
    const [active] = await tx.select({ id: seasons.id }).from(seasons).where(and(eq(seasons.groupId, input.groupId), eq(seasons.mode, season.mode), eq(seasons.state, "active"))).for("update").limit(1);
    if (active) throw new SeasonLifecycleError("active_season_exists");
    await tx.update(seasons).set({ state: "active", activatedAt: now }).where(eq(seasons.id, season.id));
    await tx.insert(auditEvents).values({ actorId, action: "season.activated", entityType: "season", entityId: season.id, revision: 2, reason: input.reason, correlationId: input.correlationId, metadata: { groupId: input.groupId, mode: season.mode, configId: season.configId } });
    return { id: season.id, state: "active" as const, activatedAt: now };
  });
}

export async function endSeason(actorId: string, rawInput: z.input<typeof endSeasonInput>, now = new Date()) {
  const input = endSeasonInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_configuration");
  return db.transaction(async (tx) => {
    await lockManager(tx, actorId, input.groupId, ["competition_admin", "product_owner"]);
    const [season] = await tx.select().from(seasons).where(and(eq(seasons.id, input.seasonId), eq(seasons.groupId, input.groupId))).for("update").limit(1);
    if (!season) throw new SeasonLifecycleError("not_found");
    if (season.state !== "active") throw new SeasonLifecycleError("not_active");
    await tx.update(seasons).set({ state: "ended", endedAt: now }).where(eq(seasons.id, season.id));
    const [auditRevision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(eq(auditEvents.entityType, "season"), eq(auditEvents.entityId, season.id)));
    await tx.insert(auditEvents).values({ actorId, action: "season.ended", entityType: "season", entityId: season.id, revision: Number(auditRevision?.value ?? 0) + 1, reason: input.reason, correlationId: input.correlationId, metadata: { groupId: input.groupId, mode: season.mode, currentPublicationId: season.currentPublicationId } });
    return { id: season.id, state: "ended" as const, endedAt: now };
  });
}
