import { and, eq, type Column, type SQL } from "drizzle-orm";

import { db } from "@/server/db";
import { groups, memberships, participants } from "@/server/db/schema";

type ParticipantColumns = { groupId: Column; userId: Column; participationStatus: Column };
type MembershipColumns = { groupId: Column; userId: Column; status: Column };

/** Joins a participant to their membership of the same competition. Pass aliased tables when the outer query already uses them. */
export function membershipOf(participant: ParticipantColumns = participants, membership: MembershipColumns = memberships): SQL {
  return and(eq(membership.groupId, participant.groupId), eq(membership.userId, participant.userId))!;
}

/**
 * An active member: an active participant whose membership is still active. Only they compete, take roster places, and
 * send or receive friend requests.
 */
export function isActiveMember(participant: ParticipantColumns = participants, membership: MembershipColumns = memberships): SQL {
  return and(eq(participant.participationStatus, "active"), eq(membership.status, "active"))!;
}

/** The signed-in user's own participant and competition while they are an active member; undefined for anyone else. */
export async function activeMemberScope(userId: string): Promise<{ participantId: string; groupId: string; groupName: string } | undefined> {
  const [scope] = await db.select({ participantId: participants.id, groupId: groups.id, groupName: groups.name }).from(participants)
    .innerJoin(groups, eq(groups.id, participants.groupId))
    .innerJoin(memberships, membershipOf())
    .where(and(eq(participants.userId, userId), isActiveMember())).limit(1);
  return scope;
}
