import "server-only";

import { and, eq, inArray, isNull, max } from "drizzle-orm";
import { z } from "zod";

import { recordEvidenceReviewInput } from "@/contracts/evidence-reviews";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { AccessError } from "@/server/auth/session-authorization";
import { db } from "@/server/db";
import { auditEvents, evidenceReviews, measurements, memberships, roleGrants } from "@/server/db/schema";

export class EvidenceReviewError extends Error {
  constructor(readonly code: "measurement_not_found" | "measurement_superseded") {
    super(code);
    this.name = "EvidenceReviewError";
  }
}

export async function recordEvidenceReview(actorId: string, rawInput: z.input<typeof recordEvidenceReviewInput>) {
  const input = recordEvidenceReviewInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "review_evidence");

  return db.transaction(async (tx) => {
    const [membership] = await tx.select({ status: memberships.status }).from(memberships).where(and(
      eq(memberships.groupId, input.groupId), eq(memberships.userId, actorId),
    )).for("update").limit(1);
    const [grant] = await tx.select({ id: roleGrants.id }).from(roleGrants).where(and(
      eq(roleGrants.groupId, input.groupId),
      eq(roleGrants.userId, actorId),
      inArray(roleGrants.role, ["reviewer"]),
      isNull(roleGrants.revokedAt),
    )).for("update").limit(1);
    if (membership?.status !== "active" || !grant) throw new AccessError("forbidden");

    const [measurement] = await tx.select({ id: measurements.id, participantId: measurements.participantId })
      .from(measurements).where(and(
        eq(measurements.id, input.measurementId), eq(measurements.groupId, input.groupId),
      )).for("update").limit(1);
    if (!measurement) throw new EvidenceReviewError("measurement_not_found");
    const [successor] = await tx.select({ id: measurements.id }).from(measurements)
      .where(eq(measurements.supersedesId, measurement.id)).limit(1);
    if (successor) throw new EvidenceReviewError("measurement_superseded");

    const [review] = await tx.insert(evidenceReviews).values({
      measurementId: measurement.id,
      reviewerId: actorId,
      decision: input.decision,
      flags: input.flags,
      reason: input.reason,
    }).returning({ id: evidenceReviews.id, createdAt: evidenceReviews.createdAt });
    if (!review) throw new Error("Evidence review insert returned no row");

    const [revision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(
      eq(auditEvents.entityType, "measurement"), eq(auditEvents.entityId, measurement.id),
    ));
    await tx.insert(auditEvents).values({
      actorId,
      action: "evidence.reviewed",
      entityType: "measurement",
      entityId: measurement.id,
      revision: Number(revision?.value ?? 0) + 1,
      reason: input.reason,
      correlationId: input.correlationId,
      metadata: {
        groupId: input.groupId,
        participantId: measurement.participantId,
        reviewId: review.id,
        decision: input.decision,
        flags: input.flags,
      },
    });
    return { id: review.id, measurementId: measurement.id, decision: input.decision, flags: input.flags, createdAt: review.createdAt };
  });
}
