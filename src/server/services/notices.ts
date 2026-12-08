import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { friendRequestNotices, awaitingReplyNotices, type ReplyNotice } from "@/domain/notices/reply-notices";
import { noticeFromRow, type Notice } from "@/domain/scheduling/expiry-notices";
import { db } from "@/server/db";
import { participantNotices, participants, seasons } from "@/server/db/schema";
import { incomingFriendRequests } from "@/server/services/friends";
import { participantRosterPlaces } from "@/server/services/season-roster";

/** A participant's open, undismissed expiry notices, oldest first, with the text the app shows. */
export async function openNotices(participantId: string): Promise<Notice[]> {
  const rows = await db.select({ id: participantNotices.id, kind: participantNotices.kind, marker: participantNotices.marker, expiresOn: participantNotices.expiresOn, mode: seasons.mode })
    .from(participantNotices).innerJoin(seasons, eq(seasons.id, participantNotices.seasonId))
    .where(and(eq(participantNotices.participantId, participantId), isNull(participantNotices.dismissedAt), isNull(participantNotices.resolvedAt)))
    .orderBy(asc(participantNotices.createdAt));
  return rows.flatMap((row) => noticeFromRow({ ...row, expiresOn: String(row.expiresOn) }) ?? []);
}

/** Dismisses one of the signed-in user's own notices. Returns false if there is no such open notice of theirs. */
export async function dismissOwnNotice(userId: string, noticeId: string, now = new Date()): Promise<boolean> {
  const own = db.select({ id: participants.id }).from(participants).where(eq(participants.userId, userId));
  const dismissed = await db.update(participantNotices).set({ dismissedAt: now })
    .where(and(eq(participantNotices.id, noticeId), inArray(participantNotices.participantId, own), isNull(participantNotices.dismissedAt)))
    .returning({ id: participantNotices.id });
  return dismissed.length > 0;
}

/**
 * A participant's open reply notices (Accept / Decline), derived from what is waiting on their answer rather than stored,
 * so each disappears by itself once answered or withdrawn: roster places awaiting a reply first, then incoming friend requests.
 */
export async function openReplyNotices(participantId: string): Promise<ReplyNotice[]> {
  const [places, requests] = await Promise.all([participantRosterPlaces(participantId), incomingFriendRequests(participantId)]);
  return [...awaitingReplyNotices(places), ...friendRequestNotices(requests)];
}
