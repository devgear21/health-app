import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { disputeEvents, disputes, groups, memberships, participants, roleGrants } from "@/server/db/schema";

import { DisputeAdmin } from "./dispute-admin";

export default async function DisputeAdminPage() {
  const session = await auth.api.getSession({ headers: await headers() }); if (!session) redirect("/sign-in");
  const [scope] = await db.select({ groupId: groups.id, groupName: groups.name }).from(memberships).innerJoin(groups, eq(groups.id, memberships.groupId)).innerJoin(roleGrants, and(eq(roleGrants.groupId, memberships.groupId), eq(roleGrants.userId, memberships.userId), inArray(roleGrants.role, ["reviewer", "competition_admin"]), isNull(roleGrants.revokedAt))).where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active"))).limit(1);
  if (!scope) return <main className="auth-shell"><section className="auth-card"><p className="eyebrow">Access restricted</p><h1>Dispute manager role required</h1></section></main>;
  const [rows, events] = await Promise.all([
    db.select({ id: disputes.id, participantAlias: participants.alias, kind: disputes.kind, subject: disputes.subject, description: disputes.description, state: disputes.state, measurementId: disputes.measurementId, createdAt: disputes.createdAt, resolvedAt: disputes.resolvedAt }).from(disputes).innerJoin(participants, eq(participants.id, disputes.participantId)).where(eq(disputes.groupId, scope.groupId)).orderBy(desc(disputes.createdAt)),
    db.select({ disputeId: disputeEvents.disputeId, action: disputeEvents.action, message: disputeEvents.message, createdAt: disputeEvents.createdAt }).from(disputeEvents).innerJoin(disputes, eq(disputes.id, disputeEvents.disputeId)).where(eq(disputes.groupId, scope.groupId)).orderBy(disputeEvents.createdAt),
  ]);
  return <DisputeAdmin groupId={scope.groupId} groupName={scope.groupName} initialItems={rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), resolvedAt: row.resolvedAt?.toISOString() ?? null, events: events.filter((event) => event.disputeId === row.id).map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })) }))}/>;
}
