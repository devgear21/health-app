import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { session } from "@/server/db/auth-schema";
import { auditEvents, memberships, participants, roleGrants } from "@/server/db/schema";
import { revokeDepsFromEnv, type RevokeDeps } from "@/server/integrations/revoke";
import { closeLiveConnections, revokeClosedConnections } from "@/server/services/device-connections";
import { deleteFriendshipsAndRequestsOf } from "@/server/services/friends";

const removeMemberInput = z.object({
  groupId: z.string().uuid(),
  userId: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
  correlationId: z.string().uuid(),
});

export class MembershipRemovalError extends Error {
  constructor(readonly code: "not_found" | "already_removed" | "self_removal") {
    super(code);
    this.name = "MembershipRemovalError";
  }
}

/**
 * Removes a member: access, roles, sessions and friendships go; their wearable connections are closed and the grants
 * revoked at the provider once the removal has committed (retention runbook: revoke provider credentials).
 */
export async function removeMember(actorId: string, rawInput: z.input<typeof removeMemberInput>, now = new Date(), revokeDeps: RevokeDeps = revokeDepsFromEnv()) {
  const input = removeMemberInput.parse(rawInput);
  // An admin removing themselves locks them out with no way back in; another admin has to do it.
  if (input.userId === actorId) throw new MembershipRemovalError("self_removal");
  await requireActorGroupAction(actorId, input.groupId, "manage_members");
  const removed = await db.transaction(async (tx) => {
    const [membership] = await tx.select().from(memberships).where(and(
      eq(memberships.groupId, input.groupId),
      eq(memberships.userId, input.userId),
    )).for("update").limit(1);
    if (!membership) throw new MembershipRemovalError("not_found");
    if (membership.status === "removed") throw new MembershipRemovalError("already_removed");

    await tx.update(memberships).set({ status: "removed", removedAt: now }).where(eq(memberships.id, membership.id));
    await tx.update(roleGrants).set({ revokedAt: now, revokedBy: actorId }).where(and(
      eq(roleGrants.groupId, input.groupId),
      eq(roleGrants.userId, input.userId),
      isNull(roleGrants.revokedAt),
    ));
    const [participant] = await tx.update(participants).set({ participationStatus: "removed" }).where(and(
      eq(participants.groupId, input.groupId),
      eq(participants.userId, input.userId),
    )).returning({ id: participants.id });
    // Friendships and friend requests go with the membership; roster places stay as season history.
    const friendsDeleted = participant ? await deleteFriendshipsAndRequestsOf(tx, participant.id) : { friendships: 0, friendRequests: 0 };
    const closed = participant ? await closeLiveConnections(tx, participant.id, undefined, now) : [];
    await tx.delete(session).where(eq(session.userId, input.userId));
    await tx.insert(auditEvents).values({
      actorId,
      action: "membership.removed",
      entityType: "membership",
      entityId: membership.id,
      revision: 1,
      reason: input.reason,
      correlationId: input.correlationId,
      metadata: { groupId: input.groupId, userId: input.userId, friendshipsDeleted: friendsDeleted.friendships, friendRequestsDeleted: friendsDeleted.friendRequests, deviceConnectionsClosed: closed.length },
    });
    return { membershipId: membership.id, removedAt: now, closed };
  });
  const { closed, ...result } = removed;
  const providerRevocations = await revokeClosedConnections(closed, revokeDeps, { actorId, reason: input.reason, correlationId: input.correlationId, groupId: input.groupId });
  return { ...result, providerRevocations };
}
