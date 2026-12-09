import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { formatDate } from "@/domain/dates";
import { readingKindLabel } from "@/domain/policies/markers";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { disputeEvents, disputes, measurements, memberships, participants } from "@/server/db/schema";
import { AppBar } from "@/ui/app-bar";

import { ParticipantDisputes } from "./participant-disputes";

export default async function DisputesPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [profile] = await db.select({ id: participants.id, status: memberships.status }).from(participants)
    .innerJoin(memberships, and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId)))
    .where(eq(participants.userId, session.user.id)).limit(1);
  if (!profile || profile.status !== "active") redirect("/profile/settings");
  const [measurementRows, disputeRows, eventRows] = await Promise.all([
    db.select({ id: measurements.id, marker: measurements.marker, capturedAt: measurements.capturedAt })
      .from(measurements).where(eq(measurements.participantId, profile.id)).orderBy(desc(measurements.capturedAt)).limit(50),
    db.select().from(disputes).where(eq(disputes.participantId, profile.id)).orderBy(desc(disputes.createdAt)),
    db.select({ disputeId: disputeEvents.disputeId, actorId: disputeEvents.actorId, action: disputeEvents.action, message: disputeEvents.message, createdAt: disputeEvents.createdAt })
      .from(disputeEvents).innerJoin(disputes, eq(disputes.id, disputeEvents.disputeId))
      .where(eq(disputes.participantId, profile.id)).orderBy(disputeEvents.createdAt),
  ]);
  return <><AppBar active="you" parent={{ href: "/profile/settings", label: "You" }} /><ParticipantDisputes
    userId={session.user.id}
    measurements={measurementRows.map((row) => ({ id: row.id, label: `${readingKindLabel(row.marker)} · ${formatDate(row.capturedAt)}` }))}
    initialDisputes={disputeRows.map((row) => ({
      id: row.id, kind: row.kind, subject: row.subject, description: row.description, state: row.state,
      measurementId: row.measurementId, createdAt: row.createdAt.toISOString(), resolvedAt: row.resolvedAt?.toISOString() ?? null,
      events: eventRows.filter((event) => event.disputeId === row.id).map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
    }))}
  /></>;
}
