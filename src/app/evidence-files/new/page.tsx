import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { formatDate } from "@/domain/dates";
import { readingKindLabel } from "@/domain/policies/markers";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { measurements, memberships, participants } from "@/server/db/schema";
import { env } from "@/server/env";
import { currentConsentDecisions } from "@/server/services/consent-state";

import { AppBar } from "@/ui/app-bar";

import { EvidenceFileForm } from "./evidence-file-form";

export default async function NewEvidenceFilePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [profile] = await db.select({ id: participants.id, status: memberships.status }).from(participants)
    .innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId),
    )).where(eq(participants.userId, session.user.id)).limit(1);
  if (!profile || profile.status !== "active") redirect("/profile/settings");
  const [consent, measurementRows] = await Promise.all([
    currentConsentDecisions(profile.id),
    db.select({ id: measurements.id, marker: measurements.marker, capturedAt: measurements.capturedAt })
      .from(measurements).where(eq(measurements.participantId, profile.id)).orderBy(desc(measurements.capturedAt)).limit(30),
  ]);
  const allowed = consent.health_data_processing === "granted" && consent.evidence_files === "granted";

  return <><AppBar active="you" parent={{ href: "/profile/settings", label: "You" }} /><main className="auth-shell measurement-shell">
    <section className="auth-card wide measurement-card">
      <h1>Upload a report</h1><p className="meta">Private report</p>
      <p>Only you and the group&apos;s reviewers can open it, and every download is logged.</p>
      <p>Attach a lab or medical report to a reading and that reading shows as Verified on the leaderboard.</p>
      {allowed ? <EvidenceFileForm
        maxBytes={env.UPLOAD_MAX_BYTES}
        measurements={measurementRows.map((row) => ({ id: row.id, label: `${readingKindLabel(row.marker)} · ${formatDate(row.capturedAt)}` }))}
      /> : <div className="empty-state"><strong>Two privacy choices needed first</strong><p>Turn on health data and report files in privacy settings, then come back to upload.</p><Link className="button primary" href="/profile/settings">Review privacy settings</Link></div>}
      <Link className="form-link" href="/profile/settings">Return to privacy & profile</Link>
    </section>
  </main></>;
}
