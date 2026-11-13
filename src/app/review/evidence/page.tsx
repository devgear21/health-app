import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { reviewState } from "@/domain/evidence/review-policy";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { evidenceFiles, evidenceReviews, groups, measurements, memberships, participants, roleGrants } from "@/server/db/schema";

import { EvidenceQueue } from "./evidence-queue";

export default async function EvidenceReviewPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [scope] = await db.select({ groupId: groups.id, groupName: groups.name }).from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .innerJoin(roleGrants, and(
      eq(roleGrants.groupId, memberships.groupId),
      eq(roleGrants.userId, memberships.userId),
      eq(roleGrants.role, "reviewer"),
      isNull(roleGrants.revokedAt),
    ))
    .where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active")))
    .limit(1);
  if (!scope) {
    return <main className="auth-shell"><section className="auth-card"><p className="eyebrow">Access restricted</p><h1>Reviewer role required</h1><p>Your current membership does not include evidence review.</p></section></main>;
  }

  const [measurementRows, reviewRows, successorRows, fileRows] = await Promise.all([
    db.select({
      id: measurements.id,
      participantAlias: participants.alias,
      marker: measurements.marker,
      source: measurements.source,
      provenance: measurements.provenance,
      originalPayload: measurements.originalPayload,
      originalUnit: measurements.originalUnit,
      normalizedPayload: measurements.normalizedPayload,
      intakeFlags: measurements.intakeFlags,
      capturedAt: measurements.capturedAt,
      sourceTimeZone: measurements.sourceTimeZone,
      method: measurements.method,
      deviceModel: measurements.deviceModel,
      submittedAt: measurements.createdAt,
    }).from(measurements).innerJoin(participants, eq(participants.id, measurements.participantId))
      .where(eq(measurements.groupId, scope.groupId)).orderBy(desc(measurements.createdAt)),
    db.select({
      measurementId: evidenceReviews.measurementId,
      decision: evidenceReviews.decision,
      reason: evidenceReviews.reason,
      flags: evidenceReviews.flags,
      reviewerId: evidenceReviews.reviewerId,
      createdAt: evidenceReviews.createdAt,
    }).from(evidenceReviews).innerJoin(measurements, eq(measurements.id, evidenceReviews.measurementId))
      .where(eq(measurements.groupId, scope.groupId)).orderBy(desc(evidenceReviews.createdAt)),
    db.select({ supersedesId: measurements.supersedesId }).from(measurements)
      .where(and(eq(measurements.groupId, scope.groupId), isNotNull(measurements.supersedesId))),
    db.select({
      id: evidenceFiles.id,
      measurementId: evidenceFiles.measurementId,
      fileName: evidenceFiles.originalFileName,
      mediaType: evidenceFiles.mediaType,
      byteSize: evidenceFiles.byteSize,
    }).from(evidenceFiles).where(and(
      eq(evidenceFiles.groupId, scope.groupId), eq(evidenceFiles.state, "available"), isNotNull(evidenceFiles.measurementId),
    )),
  ]);
  const successors = new Set(successorRows.flatMap(({ supersedesId }) => supersedesId ? [supersedesId] : []));
  const histories = new Map<string, typeof reviewRows>();
  for (const review of reviewRows) histories.set(review.measurementId, [...(histories.get(review.measurementId) ?? []), review]);

  return <EvidenceQueue
    groupId={scope.groupId}
    groupName={scope.groupName}
    initialItems={measurementRows.filter((row) => !successors.has(row.id)).map((row) => {
      const history = histories.get(row.id) ?? [];
      return {
        ...row,
        originalPayload: JSON.stringify(row.originalPayload),
        normalizedPayload: JSON.stringify(row.normalizedPayload),
        intakeFlags: Array.isArray(row.intakeFlags) ? row.intakeFlags.map(String) : [],
        capturedAt: row.capturedAt.toISOString(),
        submittedAt: row.submittedAt.toISOString(),
        currentDecision: reviewState({ latestDecision: history[0]?.decision ?? null, flags: Array.isArray(row.intakeFlags) ? row.intakeFlags.map(String) : [] }),
        files: fileRows.filter((file) => file.measurementId === row.id).map((file) => ({
          id: file.id, fileName: file.fileName, mediaType: file.mediaType, byteSize: file.byteSize,
        })),
        history: history.map((review) => ({
          ...review,
          flags: Array.isArray(review.flags) ? review.flags.map(String) : [],
          createdAt: review.createdAt.toISOString(),
        })),
      };
    })}
  />;
}
