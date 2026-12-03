import { and, desc, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { groups, invitations, memberships, participants, roleGrants } from "@/server/db/schema";

import { MemberAdmin } from "./member-admin";

export default async function MembersAdminPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [scope] = await db.select({ groupId: groups.id, groupName: groups.name }).from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .innerJoin(roleGrants, and(
      eq(roleGrants.groupId, memberships.groupId),
      eq(roleGrants.userId, memberships.userId),
      eq(roleGrants.role, "competition_admin"),
      isNull(roleGrants.revokedAt),
    ))
    .where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active")))
    .limit(1);
  if (!scope) {
    return <main className="auth-shell"><section className="auth-card"><h1>Administrator role required</h1><p className="meta">Access restricted</p><p>Your current group membership does not include member administration.</p></section></main>;
  }
  const [invitationRows, memberRows] = await Promise.all([
    db.select({
      id: invitations.id, email: invitations.recipientEmail, expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt, revokedAt: invitations.revokedAt,
    }).from(invitations).where(eq(invitations.groupId, scope.groupId)).orderBy(desc(invitations.createdAt)),
    db.select({ userId: participants.userId, alias: participants.alias, status: memberships.status }).from(participants)
      .innerJoin(memberships, and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId)))
      .where(eq(participants.groupId, scope.groupId)).orderBy(participants.alias),
  ]);
  return <MemberAdmin
    groupId={scope.groupId}
    groupName={scope.groupName}
    currentUserId={session.user.id}
    initialInvitations={invitationRows.map((row) => ({
      id: row.id,
      email: row.email,
      expiresAt: row.expiresAt.toISOString(),
      status: row.acceptedAt ? "accepted" : row.revokedAt ? "revoked" : row.expiresAt <= new Date() ? "expired" : "active",
    }))}
    initialMembers={memberRows.flatMap((row) => row.userId ? [{ userId: row.userId, alias: row.alias, status: row.status }] : [])}
  />;
}
