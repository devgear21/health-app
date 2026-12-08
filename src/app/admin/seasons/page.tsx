import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { calculationRuns, groups, memberships, publications, roleGrants, scoringConfigs, seasons } from "@/server/db/schema";
import { env } from "@/server/env";
import { membersNotOnRoster, seasonRoster } from "@/server/services/season-roster";
import { SeasonAdmin } from "./season-admin";

/** The newest configuration's rules that set marker weights, to prefill the scoring form. */
function latestScoringRules(rules: unknown[]): Record<string, unknown> | null {
  const found = rules.find((row) => row && typeof row === "object" && !Array.isArray(row) && typeof (row as { weights?: unknown }).weights === "object" && Array.isArray((row as { activeMarkers?: unknown }).activeMarkers));
  return (found as Record<string, unknown> | undefined) ?? null;
}

export default async function SeasonAdminPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const scopes = await db.select({ groupId: groups.id, groupName: groups.name, role: roleGrants.role }).from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .innerJoin(roleGrants, and(eq(roleGrants.groupId, memberships.groupId), eq(roleGrants.userId, memberships.userId), inArray(roleGrants.role, ["competition_admin", "product_owner"]), isNull(roleGrants.revokedAt)))
    .where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active")));
  const scope = scopes[0];
  if (!scope) return <main className="auth-shell"><section className="auth-card"><h1>Season manager role required</h1><p className="meta">Access restricted</p></section></main>;
  const roles = [...new Set(scopes.filter((row) => row.groupId === scope.groupId).map((row) => row.role))];
  const [configs, seasonRows, runRows, publicationRows] = await Promise.all([
    db.select({ id: scoringConfigs.id, version: scoringConfigs.version, state: scoringConfigs.state, activation: scoringConfigs.rules, frozenAt: scoringConfigs.frozenAt, effectiveFrom: scoringConfigs.effectiveFrom, createdAt: scoringConfigs.createdAt }).from(scoringConfigs).where(eq(scoringConfigs.groupId, scope.groupId)).orderBy(desc(scoringConfigs.createdAt)),
    db.select({ id: seasons.id, name: seasons.name, mode: seasons.mode, state: seasons.state, configId: seasons.configId, configVersion: scoringConfigs.version, startsOn: seasons.startsOn, endsOn: seasons.endsOn, baselineStartsOn: seasons.baselineStartsOn, baselineEndsOn: seasons.baselineEndsOn, currentPublicationId: seasons.currentPublicationId, activatedAt: seasons.activatedAt }).from(seasons).innerJoin(scoringConfigs, eq(scoringConfigs.id, seasons.configId)).where(eq(seasons.groupId, scope.groupId)).orderBy(desc(seasons.createdAt)),
    db.select({ id: calculationRuns.id, seasonId: calculationRuns.seasonId, state: calculationRuns.state, cutoffAt: calculationRuns.cutoffAt, configVersion: calculationRuns.configVersion, engineVersion: calculationRuns.engineVersion, createdAt: calculationRuns.createdAt, completedAt: calculationRuns.completedAt }).from(calculationRuns).innerJoin(seasons, eq(seasons.id, calculationRuns.seasonId)).where(eq(seasons.groupId, scope.groupId)).orderBy(desc(calculationRuns.createdAt)),
    db.select({ id: publications.id, seasonId: publications.seasonId, runId: publications.runId, sequence: publications.sequence, state: publications.state, manifestHash: publications.manifestHash, reason: publications.reason, publishedAt: publications.publishedAt, unpublishedAt: publications.unpublishedAt }).from(publications).innerJoin(seasons, eq(seasons.id, publications.seasonId)).where(eq(seasons.groupId, scope.groupId)).orderBy(desc(publications.publishedAt)),
  ]);
  // Rosters are a competition admin's to manage, so only they load them.
  const rosters = roles.includes("competition_admin") ? Object.fromEntries(await Promise.all(seasonRows.map(async (season) => {
    const [roster, candidates] = await Promise.all([seasonRoster(season.id), membersNotOnRoster(scope.groupId, season.id)]);
    return [season.id, { roster: roster.map(({ participantId, alias, state }) => ({ participantId, alias, state })), candidates }] as const;
  }))) : {};
  return <SeasonAdmin rosters={rosters} groupId={scope.groupId} groupName={scope.groupName} roles={roles} officialEnabled={env.OFFICIAL_ACTIVATION_ENABLED} latestRules={latestScoringRules(configs.map((row) => row.activation))} configs={configs.map((row) => ({ ...row, activation: (row.activation as { activation?: string }).activation ?? "unknown", frozenAt: row.frozenAt?.toISOString() ?? null, effectiveFrom: row.effectiveFrom?.toISOString() ?? null, createdAt: row.createdAt.toISOString() }))} seasons={seasonRows.map((row) => ({ ...row, activatedAt: row.activatedAt?.toISOString() ?? null }))} runs={runRows.map((row) => ({ ...row, cutoffAt: row.cutoffAt.toISOString(), createdAt: row.createdAt.toISOString(), completedAt: row.completedAt?.toISOString() ?? null }))} publications={publicationRows.map((row) => ({ ...row, publishedAt: row.publishedAt.toISOString(), unpublishedAt: row.unpublishedAt?.toISOString() ?? null }))}/>;
}
