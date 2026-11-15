import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { consentEvents, measurements, memberships, participants } from "@/server/db/schema";
import { env } from "@/server/env";

import { EvidenceFileForm } from "./evidence-file-form";

export default async function NewEvidenceFilePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [profile] = await db.select({ id: participants.id, status: memberships.status }).from(participants)
    .innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId),
    )).where(eq(participants.userId, session.user.id)).limit(1);
  if (!profile || profile.status !== "active") redirect("/profile/settings");
  const [decisions, measurementRows] = await Promise.all([
    db.select({ purpose: consentEvents.purpose, decision: consentEvents.decision }).from(consentEvents)
      .where(eq(consentEvents.participantId, profile.id)).orderBy(desc(consentEvents.occurredAt), desc(consentEvents.createdAt)),
    db.select({ id: measurements.id, marker: measurements.marker, capturedAt: measurements.capturedAt })
      .from(measurements).where(eq(measurements.participantId, profile.id)).orderBy(desc(measurements.capturedAt)).limit(30),
  ]);
  const latest = new Map<string, string>();
  for (const decision of decisions) if (!latest.has(decision.purpose)) latest.set(decision.purpose, decision.decision);
  const allowed = latest.get("health_data_processing") === "granted" && latest.get("evidence_files") === "granted";

  return <main className="auth-shell measurement-shell">
    <Link className="wordmark" href="/">Health Leaderboard</Link>
    <section className="auth-card wide measurement-card">
      <p className="eyebrow">Private evidence</p><h1>Upload a report</h1>
      <p>Files remain private. Only you and authorized evidence reviewers can download them; every download is audited.</p>
      <p>Attach a lab or medical report to a reading and that reading shows as Verified on the leaderboard.</p>
      {allowed ? <EvidenceFileForm
        maxBytes={env.UPLOAD_MAX_BYTES}
        measurements={measurementRows.map((row) => ({ id: row.id, label: `${row.marker.replaceAll("_", " ")} · ${row.capturedAt.toLocaleDateString()}` }))}
      /> : <div className="empty-state"><strong>File and health-data consent required</strong><p>Grant both choices in privacy settings before uploading supporting evidence.</p><Link className="button primary" href="/profile/settings">Review privacy settings</Link></div>}
      <Link className="form-link" href="/profile/settings">Return to privacy & profile</Link>
    </section>
  </main>;
}
