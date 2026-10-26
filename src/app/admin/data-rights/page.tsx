import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { deletionRequests, groups, memberships, participants, roleGrants } from "@/server/db/schema";

import { DataRightsAdmin } from "./data-rights-admin";

export default async function DataRightsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [scope] = await db.select({ groupId: groups.id, groupName: groups.name }).from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .innerJoin(roleGrants, and(
      eq(roleGrants.groupId, memberships.groupId), eq(roleGrants.userId, memberships.userId),
      inArray(roleGrants.role, ["competition_admin", "product_owner"]), isNull(roleGrants.revokedAt),
    )).where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active"))).limit(1);
  if (!scope) return <main className="auth-shell"><section className="auth-card"><p className="eyebrow">Access restricted</p><h1>Data-rights role required</h1></section></main>;
  const requests = await db.select({
    id: deletionRequests.id,
    participantId: deletionRequests.participantId,
    alias: participants.alias,
    reason: deletionRequests.reason,
    state: deletionRequests.state,
    outcome: deletionRequests.outcome,
    resolutionRationale: deletionRequests.resolutionRationale,
    createdAt: deletionRequests.createdAt,
    resolvedAt: deletionRequests.resolvedAt,
    executionPolicyVersion: deletionRequests.executionPolicyVersion,
    executionSummary: deletionRequests.executionSummary,
    executedAt: deletionRequests.executedAt,
  }).from(deletionRequests).innerJoin(participants, eq(participants.id, deletionRequests.participantId))
    .where(eq(deletionRequests.groupId, scope.groupId)).orderBy(desc(deletionRequests.createdAt)).limit(100);
  return <main className="admin-shell"><header className="admin-header"><div><Link className="wordmark" href="/">Health Leaderboard</Link><p className="eyebrow">{scope.groupName}</p><h1>Data-rights requests</h1><p className="lede">Record deletion outcomes without concealing lawful retention exceptions or rewriting audit history.</p></div><Link className="button ghost" href="/admin/operations">Operations</Link></header><DataRightsAdmin groupId={scope.groupId} initialRequests={requests.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), resolvedAt: row.resolvedAt?.toISOString() ?? null, executedAt: row.executedAt?.toISOString() ?? null }))} /></main>;
}
