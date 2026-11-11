import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { consentEvents, memberships, participants } from "@/server/db/schema";

import { MeasurementForm } from "./measurement-form";

export default async function NewMeasurementPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [profile] = await db.select({ id: participants.id, status: memberships.status, timeZone: participants.timeZone })
    .from(participants).innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId),
    )).where(eq(participants.userId, session.user.id)).limit(1);
  if (!profile || profile.status !== "active") redirect("/profile/settings");
  const [consent] = await db.select({ decision: consentEvents.decision }).from(consentEvents).where(and(
    eq(consentEvents.participantId, profile.id), eq(consentEvents.purpose, "health_data_processing"),
  )).orderBy(desc(consentEvents.occurredAt), desc(consentEvents.createdAt)).limit(1);

  return (
    <main className="auth-shell measurement-shell">
      <Link className="wordmark" href="/">Health Leaderboard</Link>
      <section className="auth-card wide measurement-card">
        <p className="eyebrow">Self-reported evidence</p>
        <h1>Add a measurement</h1>
        <p>New entries stay provisional until the evidence rules and, where required, an authorized reviewer accept them.</p>
        {consent?.decision === "granted"
          ? <MeasurementForm initialTimeZone={profile.timeZone} />
          : <div className="empty-state"><strong>Health-data consent required</strong><p>Grant health-data processing consent in your privacy settings before submitting measurements.</p><Link className="button primary" href="/profile/settings">Review privacy settings</Link></div>}
        <Link className="form-link" href="/profile/settings">Return to privacy & profile</Link>
      </section>
    </main>
  );
}
