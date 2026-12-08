import "server-only";

import { and, asc, count, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";

import { friendDecision, friendRelation, type FriendPair, type FriendRefusal, type FriendRelation } from "@/domain/friends/decision";
import { db } from "@/server/db";
import { auditEvents, friendRequests, friendships, memberships, participants } from "@/server/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Reader = Tx | typeof db;

export type FriendErrorCode = FriendRefusal | "participant_not_found" | "not_a_member";

export class FriendError extends Error {
  constructor(readonly code: FriendErrorCode) {
    super(code);
    this.name = "FriendError";
  }
}

/** The HTTP status a route answers a friend refusal with. Someone in another competition looks like no one at all. */
export function friendErrorStatus(code: FriendErrorCode): number {
  if (code === "participant_not_found" || code === "other_competition") return 404;
  if (code === "not_a_member") return 403;
  if (code === "self") return 400;
  return 409;
}

/** Active participants whose membership is still active: the only people who can send or receive friend requests. */
const activeMember = and(eq(participants.participationStatus, "active"), eq(memberships.status, "active"));
const membershipOf = and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId));

const friendActionInput = z.object({
  participantId: z.string().uuid(),
  action: z.enum(["send", "cancel", "accept", "decline", "unfriend"]),
  correlationId: z.string().uuid(),
});

const auditActions = { opened: "friend_request.sent", accepted: "friend_request.accepted", cancelled: "friend_request.cancelled", declined: "friend_request.declined" } as const;

/**
 * The signed-in participant's friend action towards another participant: send, cancel, accept, decline or unfriend.
 * Sending to someone who already asked accepts their request. Declines and unfriends are never shown to the other person.
 */
export async function friendAction(userId: string, rawInput: z.input<typeof friendActionInput>, now = new Date()): Promise<{ participantId: string; relation: FriendRelation }> {
  const input = friendActionInput.parse(rawInput);
  return db.transaction(async (tx) => {
    const [self] = await tx.select({ id: participants.id, groupId: participants.groupId, participationStatus: participants.participationStatus, membershipStatus: memberships.status })
      .from(participants).innerJoin(memberships, membershipOf).where(eq(participants.userId, userId)).limit(1);
    if (!self || self.participationStatus !== "active" || self.membershipStatus !== "active") throw new FriendError("not_a_member");
    const [other] = await tx.select({ id: participants.id, groupId: participants.groupId, participationStatus: participants.participationStatus, membershipStatus: memberships.status })
      .from(participants).leftJoin(memberships, membershipOf).where(eq(participants.id, input.participantId)).limit(1);
    if (!other) throw new FriendError("participant_not_found");
    const sameCompetition = other.groupId === self.groupId;
    if (sameCompetition && other.id !== self.id && (other.participationStatus !== "active" || other.membershipStatus !== "active")) throw new FriendError("participant_not_found");

    // Both people's rows, in id order, so two actions on the same pair never interleave.
    if (sameCompetition) await tx.select({ id: participants.id }).from(participants).where(inArray(participants.id, [self.id, other.id])).orderBy(asc(participants.id)).for("update");
    const [low, high] = self.id < other.id ? [self.id, other.id] : [other.id, self.id];
    const [friendship] = await tx.select({ id: friendships.id }).from(friendships).where(and(eq(friendships.participantLowId, low), eq(friendships.participantHighId, high))).limit(1);
    const [open] = await tx.select({ id: friendRequests.id, senderId: friendRequests.senderId }).from(friendRequests)
      .where(and(eq(friendRequests.state, "open"), or(
        and(eq(friendRequests.senderId, self.id), eq(friendRequests.recipientId, other.id)),
        and(eq(friendRequests.senderId, other.id), eq(friendRequests.recipientId, self.id)),
      ))).limit(1);
    const pair: FriendPair = { friends: Boolean(friendship), openRequestFrom: open ? (open.senderId === self.id ? "actor" : "other") : null };

    const decision = friendDecision({ action: input.action, pair, self: self.id === other.id, sameCompetition });
    if (!decision.ok) throw new FriendError(decision.refusal);

    const event = { actorId: userId, correlationId: input.correlationId };
    if (decision.request === "opened") {
      const [request] = await tx.insert(friendRequests).values({ groupId: self.groupId, senderId: self.id, recipientId: other.id, state: "open", stateChangedAt: now }).returning({ id: friendRequests.id });
      if (!request) throw new Error("Friend request insert returned no row");
      await recordFriendEvent(tx, { ...event, entityType: "friend_request", entityId: request.id, action: auditActions.opened, metadata: { groupId: self.groupId, senderId: self.id, recipientId: other.id } });
    } else if (decision.request && open) {
      await tx.update(friendRequests).set({ state: decision.request, stateChangedAt: now }).where(eq(friendRequests.id, open.id));
      await recordFriendEvent(tx, {
        ...event, entityType: "friend_request", entityId: open.id, action: auditActions[decision.request],
        metadata: { groupId: self.groupId, senderId: open.senderId, recipientId: open.senderId === self.id ? other.id : self.id, to: decision.request },
      });
    }
    if (decision.friends && !friendship) {
      const [created] = await tx.insert(friendships).values({ groupId: self.groupId, participantLowId: low, participantHighId: high }).returning({ id: friendships.id });
      if (!created) throw new Error("Friendship insert returned no row");
      await recordFriendEvent(tx, { ...event, entityType: "friendship", entityId: created.id, action: "friendship.created", metadata: { groupId: self.groupId, participantIds: [low, high] } });
    } else if (!decision.friends && friendship) {
      await tx.delete(friendships).where(eq(friendships.id, friendship.id));
      await recordFriendEvent(tx, { ...event, entityType: "friendship", entityId: friendship.id, action: "friendship.ended", metadata: { groupId: self.groupId, participantIds: [low, high], endedBy: self.id } });
    }

    const openRequestFrom = decision.request === "opened" ? "actor" : decision.request === null ? pair.openRequestFrom : null;
    return { participantId: other.id, relation: friendRelation({ friends: decision.friends, openRequestFrom }) };
  });
}

async function recordFriendEvent(tx: Tx, event: { actorId: string; entityType: "friend_request" | "friendship"; entityId: string; action: string; correlationId: string; metadata: Record<string, unknown> }) {
  const previous = await tx.select({ revision: auditEvents.revision }).from(auditEvents)
    .where(and(eq(auditEvents.entityType, event.entityType), eq(auditEvents.entityId, event.entityId)));
  const revision = previous.reduce((highest, row) => Math.max(highest, row.revision), 0) + 1;
  await tx.insert(auditEvents).values({
    actorId: event.actorId, action: event.action, entityType: event.entityType, entityId: event.entityId, revision,
    reason: "participant_self_service", correlationId: event.correlationId, metadata: event.metadata,
  });
}

/** The competition of an active participant with an active membership, or null for anyone else. */
async function activeGroupOf(reader: Reader, participantId: string): Promise<string | null> {
  const [row] = await reader.select({ groupId: participants.groupId }).from(participants).innerJoin(memberships, membershipOf)
    .where(and(eq(participants.id, participantId), activeMember)).limit(1);
  return row?.groupId ?? null;
}

/**
 * The friend action to show for every other active member of the participant's competition (Add friend, Requested,
 * Respond, Friends). Anyone missing from the map (removed, another competition, the participant themself) gets none.
 */
export async function friendRelations(participantId: string): Promise<Map<string, FriendRelation>> {
  const groupId = await activeGroupOf(db, participantId);
  if (!groupId) return new Map();
  const [members, friendRows, openRows] = await Promise.all([
    db.select({ id: participants.id }).from(participants).innerJoin(memberships, membershipOf).where(and(eq(participants.groupId, groupId), activeMember)),
    db.select({ low: friendships.participantLowId, high: friendships.participantHighId }).from(friendships)
      .where(or(eq(friendships.participantLowId, participantId), eq(friendships.participantHighId, participantId))),
    db.select({ senderId: friendRequests.senderId, recipientId: friendRequests.recipientId }).from(friendRequests)
      .where(and(eq(friendRequests.state, "open"), or(eq(friendRequests.senderId, participantId), eq(friendRequests.recipientId, participantId)))),
  ]);
  const friends = new Set(friendRows.map((row) => (row.low === participantId ? row.high : row.low)));
  const sentTo = new Set(openRows.filter((row) => row.senderId === participantId).map((row) => row.recipientId));
  const receivedFrom = new Set(openRows.filter((row) => row.recipientId === participantId).map((row) => row.senderId));
  return new Map(members.filter((member) => member.id !== participantId).map((member) => [member.id, friendRelation({
    friends: friends.has(member.id),
    openRequestFrom: sentTo.has(member.id) ? "actor" : receivedFrom.has(member.id) ? "other" : null,
  })]));
}

export type FriendEntry = { participantId: string; alias: string; hasPhoto: boolean; since: Date };

/** A participant's friends who are still active members, in alias order. */
export async function friendsOf(participantId: string): Promise<FriendEntry[]> {
  const rows = await db.select({ low: friendships.participantLowId, high: friendships.participantHighId, since: friendships.createdAt }).from(friendships)
    .where(or(eq(friendships.participantLowId, participantId), eq(friendships.participantHighId, participantId)));
  if (rows.length === 0) return [];
  const since = new Map(rows.map((row) => [row.low === participantId ? row.high : row.low, row.since]));
  const people = await db.select({ participantId: participants.id, alias: participants.alias, photoStorageKey: participants.photoStorageKey })
    .from(participants).innerJoin(memberships, membershipOf)
    .where(and(inArray(participants.id, [...since.keys()]), activeMember)).orderBy(asc(participants.alias));
  return people.map(({ photoStorageKey, ...person }) => ({ ...person, hasPhoto: Boolean(photoStorageKey), since: since.get(person.participantId)! }));
}

export type FriendRequestEntry = { requestId: string; participantId: string; alias: string; hasPhoto: boolean; sentAt: Date };

/** Open requests to or from a participant, with the other person (still an active member), oldest first. */
async function openRequests(participantId: string, direction: "incoming" | "sent"): Promise<FriendRequestEntry[]> {
  const [mine, theirs] = direction === "incoming" ? [friendRequests.recipientId, friendRequests.senderId] : [friendRequests.senderId, friendRequests.recipientId];
  const rows = await db.select({ requestId: friendRequests.id, participantId: participants.id, alias: participants.alias, photoStorageKey: participants.photoStorageKey, sentAt: friendRequests.createdAt })
    .from(friendRequests).innerJoin(participants, eq(participants.id, theirs)).innerJoin(memberships, membershipOf)
    .where(and(eq(mine, participantId), eq(friendRequests.state, "open"), activeMember)).orderBy(asc(friendRequests.createdAt), asc(participants.alias));
  return rows.map(({ photoStorageKey, ...row }) => ({ ...row, hasPhoto: Boolean(photoStorageKey) }));
}

/** Requests others have sent the participant that are still open: the Requests tab and the dashboard notices. */
export function incomingFriendRequests(participantId: string): Promise<FriendRequestEntry[]> {
  return openRequests(participantId, "incoming");
}

/** Requests the participant sent that are still open. A declined request simply leaves this list. */
export function sentFriendRequests(participantId: string): Promise<FriendRequestEntry[]> {
  return openRequests(participantId, "sent");
}

/** How many open requests are waiting for the participant: the app bar badge. */
export async function incomingFriendRequestCount(participantId: string): Promise<number> {
  const [row] = await db.select({ count: count() }).from(friendRequests)
    .innerJoin(participants, eq(participants.id, friendRequests.senderId)).innerJoin(memberships, membershipOf)
    .where(and(eq(friendRequests.recipientId, participantId), eq(friendRequests.state, "open"), activeMember));
  return row?.count ?? 0;
}

/** The app bar badge for a signed-in user: their incoming open requests, or null when they are not an active member. */
export async function incomingFriendRequestCountForUser(userId: string): Promise<number | null> {
  const [self] = await db.select({ id: participants.id }).from(participants).innerJoin(memberships, membershipOf)
    .where(and(eq(participants.userId, userId), activeMember)).limit(1);
  return self ? incomingFriendRequestCount(self.id) : null;
}

/**
 * Deletes every friendship and friend request (any state, either direction) of a participant, inside the caller's
 * transaction: for removing a member and executing a data deletion.
 */
export async function deleteFriendshipsAndRequestsOf(tx: Reader, participantId: string): Promise<{ friendships: number; friendRequests: number }> {
  const deletedFriendships = await tx.delete(friendships)
    .where(or(eq(friendships.participantLowId, participantId), eq(friendships.participantHighId, participantId))).returning({ id: friendships.id });
  const deletedRequests = await tx.delete(friendRequests)
    .where(or(eq(friendRequests.senderId, participantId), eq(friendRequests.recipientId, participantId))).returning({ id: friendRequests.id });
  return { friendships: deletedFriendships.length, friendRequests: deletedRequests.length };
}
