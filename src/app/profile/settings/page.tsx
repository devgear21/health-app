import { and, desc, eq, isNull, notExists } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { latestConsentDecisions } from "@/domain/profiles/consent";
import { canSelfDeclareScoringProfile } from "@/domain/profiles/scoring-attributes";
import { reviewState } from "@/domain/evidence/review-policy";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { consentEvents, deletionRequests, evidenceFiles, evidenceReviews, groups, measurements, memberships, participants, publications, roleGrants, scoreSnapshots, scoringProfiles, seasons } from "@/server/db/schema";
import { env } from "@/server/env";
import { adminSectionsForRoles } from "@/server/services/admin-sections";
import { ownDevices } from "@/server/services/device-connections";
import type { Provider } from "@/domain/integrations/marker-source";
import { AppBar } from "@/ui/app-bar";

import { ProfileSettings } from "./profile-settings";

const successor = alias(measurements, "successor");

export default async function ProfileSettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const [profile] = await db.select({
    id: participants.id,
    groupId: participants.groupId,
    groupName: groups.name,
    alias: participants.alias,
    timeZone: participants.timeZone,
    privacyPreset: participants.privacyPreset,
    hasPhoto: participants.photoStorageKey,
    membershipStatus: memberships.status,
  }).from(participants)
    .innerJoin(groups, eq(groups.id, participants.groupId))
    .innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId),
      eq(memberships.userId, participants.userId),
    ))
    .where(eq(participants.userId, session.user.id))
    .limit(1);

  if (!profile || profile.membershipStatus !== "active") {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <h1>No active membership</h1>
          <p className="meta">Profile unavailable</p>
          <p>Your profile settings are available only while your group membership is active.</p>
          <Link className="button ghost" href="/">Return home</Link>
        </section>
      </main>
    );
  }

  const [latestWeight] = await db.select({ originalPayload: measurements.originalPayload, originalUnit: measurements.originalUnit, capturedAt: measurements.capturedAt })
    .from(measurements).where(and(eq(measurements.participantId, profile.id), eq(measurements.marker, "body_weight"), notExists(db.select({ id: successor.id }).from(successor).where(eq(successor.supersedesId, measurements.id)))))
    .orderBy(desc(measurements.capturedAt)).limit(1);
  const [events, currentScoringProfile, measurementRows, reviewRows, correctionRows, fileRows, seasonRows, deletionRows, roleRows] = await Promise.all([
    db.select({
      purpose: consentEvents.purpose,
      decision: consentEvents.decision,
      occurredAt: consentEvents.occurredAt,
    }).from(consentEvents).where(eq(consentEvents.participantId, profile.id)),
    db.select({
      version: scoringProfiles.version,
      ageBand: scoringProfiles.ageBand,
      dateOfBirth: scoringProfiles.dateOfBirth,
      referenceCategory: scoringProfiles.referenceCategory,
      verifiedHeightCm: scoringProfiles.verifiedHeightCm,
      effectiveFrom: scoringProfiles.effectiveFrom,
    }).from(scoringProfiles)
      .where(eq(scoringProfiles.participantId, profile.id))
      .orderBy(desc(scoringProfiles.version))
      .limit(1),
    db.select({
      id: measurements.id,
      marker: measurements.marker,
      originalPayload: measurements.originalPayload,
      originalUnit: measurements.originalUnit,
      capturedAt: measurements.capturedAt,
      source: measurements.source,
      intakeFlags: measurements.intakeFlags,
    }).from(measurements).where(eq(measurements.participantId, profile.id))
      .orderBy(desc(measurements.capturedAt)).limit(8),
    db.select({ measurementId: evidenceReviews.measurementId, decision: evidenceReviews.decision })
      .from(evidenceReviews).innerJoin(measurements, eq(measurements.id, evidenceReviews.measurementId))
      .where(eq(measurements.participantId, profile.id)).orderBy(desc(evidenceReviews.createdAt)),
    db.select({ supersedesId: measurements.supersedesId }).from(measurements)
      .where(eq(measurements.participantId, profile.id)),
    db.select({
      id: evidenceFiles.id,
      fileName: evidenceFiles.originalFileName,
      mediaType: evidenceFiles.mediaType,
      byteSize: evidenceFiles.byteSize,
      createdAt: evidenceFiles.createdAt,
    }).from(evidenceFiles).where(and(
      eq(evidenceFiles.participantId, profile.id), eq(evidenceFiles.state, "available"),
    )).orderBy(desc(evidenceFiles.createdAt)).limit(10),
    db.select({ name: seasons.name, mode: seasons.mode, state: seasons.state, startsOn: seasons.startsOn, endsOn: seasons.endsOn, publicationId: publications.id, publishedAt: publications.publishedAt, eligibility: scoreSnapshots.eligibility, overallRank: scoreSnapshots.overallRank, overallScore: scoreSnapshots.overallScore, healthScore: scoreSnapshots.healthScore, improvementScore: scoreSnapshots.improvementScore })
      .from(seasons).leftJoin(publications, eq(publications.id, seasons.currentPublicationId)).leftJoin(scoreSnapshots, and(eq(scoreSnapshots.runId, publications.runId), eq(scoreSnapshots.participantId, profile.id)))
      .where(eq(seasons.groupId, profile.groupId)).orderBy(desc(seasons.createdAt)).limit(1),
    db.select({ id: deletionRequests.id, state: deletionRequests.state, outcome: deletionRequests.outcome, createdAt: deletionRequests.createdAt, resolvedAt: deletionRequests.resolvedAt })
      .from(deletionRequests).where(eq(deletionRequests.participantId, profile.id)).orderBy(desc(deletionRequests.createdAt)).limit(1),
    db.select({ role: roleGrants.role }).from(roleGrants)
      .where(and(eq(roleGrants.groupId, profile.groupId), eq(roleGrants.userId, session.user.id), isNull(roleGrants.revokedAt))),
  ]);
  // A provider's card appears only while its env switch is on (ADR 0006).
  const enabledProviders = ([env.WHOOP_ENABLED && "whoop", env.APPLE_INGEST_ENABLED && "apple_hae"] as const).filter((provider): provider is Provider => Boolean(provider));
  const devices = enabledProviders.length ? await ownDevices(session.user.id, enabledProviders) : [];
  const roles = new Set<string>(roleRows.map(({ role }) => role));
  const adminLinks = adminSectionsForRoles(roles);

  const decisions = latestConsentDecisions(events);
  const scoring = currentScoringProfile[0];
  const canEditScoring = canSelfDeclareScoringProfile({ hasProfile: Boolean(scoring), seasonActive: seasonRows[0]?.state === "active" });
  const latestReviews = new Map<string, string>();
  for (const review of reviewRows) if (!latestReviews.has(review.measurementId)) latestReviews.set(review.measurementId, review.decision);
  const superseded = new Set(correctionRows.flatMap(({ supersedesId }) => supersedesId ? [supersedesId] : []));
  const displayValue = (payload: unknown, unit: string) => {
    if (!payload || typeof payload !== "object") return unit;
    const values = payload as Record<string, unknown>;
    const value = values.value ?? values.duration;
    return typeof value === "string" ? `${value} ${unit}` : unit;
  };
  return <><AppBar active="you" title="You" /><ProfileSettings
    groupName={profile.groupName}
    adminLinks={adminLinks}
    devices={devices.map((device) => ({ provider: device.provider, connected: device.connection !== null, lastSyncedAt: device.connection?.lastSyncedAt?.toISOString() ?? null, supplies: device.supplies }))}
    email={session.user.email}
    participantId={profile.id}
    initialHasPhoto={Boolean(profile.hasPhoto)}
    initialProfile={{ alias: profile.alias, timeZone: profile.timeZone, privacyPreset: profile.privacyPreset }}
    initialDecisions={decisions}
    noticeVersion={env.PRIVACY_NOTICE_VERSION}
    canEditScoring={canEditScoring}
    currentWeight={latestWeight ? { value: displayValue(latestWeight.originalPayload, latestWeight.originalUnit), capturedAt: latestWeight.capturedAt.toISOString() } : null}
    scoringProfile={scoring ? {
      ...scoring,
      effectiveFrom: scoring.effectiveFrom.toISOString(),
    } : null}
    seasonStatus={seasonRows[0] ? { ...seasonRows[0], publishedAt: seasonRows[0].publishedAt?.toISOString() ?? null } : null}
    recentEvidence={measurementRows.map((row) => ({
      id: row.id,
      marker: row.marker,
      value: displayValue(row.originalPayload, row.originalUnit),
      source: row.source,
      capturedAt: row.capturedAt.toISOString(),
      status: superseded.has(row.id) ? "superseded" : reviewState({ latestDecision: latestReviews.get(row.id) ?? null, flags: Array.isArray(row.intakeFlags) ? row.intakeFlags.map(String) : [] }).replaceAll("_", " "),
    }))}
    evidenceFiles={fileRows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
    deletionRequest={deletionRows[0] ? { ...deletionRows[0], createdAt: deletionRows[0].createdAt.toISOString(), resolvedAt: deletionRows[0].resolvedAt?.toISOString() ?? null } : null}
  /></>;
}
