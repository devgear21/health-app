import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { expiryNoticeText } from "@/domain/scheduling/expiry-notices";
import type { NoticeKind } from "@/domain/scheduling/whats-due";
import { db } from "@/server/db";
import { participantNotices, participants, seasons } from "@/server/db/schema";

export type OpenNotice = { id: string; kind: NoticeKind; text: string; simulation: boolean };

/** A participant's undismissed expiry notices, oldest first, with the text the app shows. */
export async function openNotices(participantId: string): Promise<OpenNotice[]> {
  const rows = await db.select({ id: participantNotices.id, kind: participantNotices.kind, marker: participantNotices.marker, expiresOn: participantNotices.expiresOn, mode: seasons.mode })
    .from(participantNotices).innerJoin(seasons, eq(seasons.id, participantNotices.seasonId))
    .where(and(eq(participantNotices.participantId, participantId), isNull(participantNotices.dismissedAt)))
    .orderBy(asc(participantNotices.createdAt));
  return rows.map((row) => {
    const kind = row.kind as NoticeKind;
    return { id: row.id, kind, text: expiryNoticeText({ kind, marker: row.marker, expiresOn: String(row.expiresOn) }), simulation: row.mode === "simulation" };
  });
}

/** Dismisses one of the signed-in user's own notices. Returns false if there is no such open notice of theirs. */
export async function dismissOwnNotice(userId: string, noticeId: string, now = new Date()): Promise<boolean> {
  const own = db.select({ id: participants.id }).from(participants).where(eq(participants.userId, userId));
  const dismissed = await db.update(participantNotices).set({ dismissedAt: now })
    .where(and(eq(participantNotices.id, noticeId), inArray(participantNotices.participantId, own), isNull(participantNotices.dismissedAt)))
    .returning({ id: participantNotices.id });
  return dismissed.length > 0;
}
