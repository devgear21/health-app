import "server-only";

import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { requireActorGroupAction } from "@/server/auth/group-access";
import { AccessError } from "@/server/auth/session-authorization";
import { db } from "@/server/db";
import { auditEvents, memberships, participants, roleGrants, scoringProfiles } from "@/server/db/schema";

const createScoringProfileInput = z.object({
  groupId: z.string().uuid(),
  participantId: z.string().uuid(),
  ageBand: z.enum(["20-29", "30-39", "40-49", "50-59", "60-69", "70-79"]),
  referenceCategory: z.enum(["Male", "Female"]),
  verifiedHeightCm: z.string().regex(/^\d{2,3}(?:\.\d{1,3})?$/),
  correctionOfId: z.string().uuid().optional(),
  reason: z.string().trim().min(1).max(500),
  correlationId: z.string().uuid(),
});

export class ScoringProfileError extends Error {
  constructor(readonly code: "participant_not_found" | "correction_not_found") {
    super(code);
    this.name = "ScoringProfileError";
  }
}

export async function createScoringProfile(actorId: string, rawInput: z.input<typeof createScoringProfileInput>, now = new Date()) {
  const input = createScoringProfileInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_scoring_profiles");
  return db.transaction(async (tx) => {
    const [membership] = await tx.select({ status: memberships.status }).from(memberships).where(and(
      eq(memberships.groupId, input.groupId), eq(memberships.userId, actorId),
    )).for("update").limit(1);
    const [grant] = await tx.select({ id: roleGrants.id }).from(roleGrants).where(and(
      eq(roleGrants.groupId, input.groupId),
      eq(roleGrants.userId, actorId),
      inArray(roleGrants.role, ["reviewer", "competition_admin"]),
      isNull(roleGrants.revokedAt),
    )).for("update").limit(1);
    if (membership?.status !== "active" || !grant) throw new AccessError("forbidden");
    const [participant] = await tx.select({ id: participants.id }).from(participants).where(and(
      eq(participants.id, input.participantId), eq(participants.groupId, input.groupId),
    )).for("update").limit(1);
    if (!participant) throw new ScoringProfileError("participant_not_found");
    const [current] = await tx.select().from(scoringProfiles)
      .where(eq(scoringProfiles.participantId, participant.id))
      .orderBy(desc(scoringProfiles.version)).limit(1);
    if (input.correctionOfId) {
      const [corrected] = await tx.select({ id: scoringProfiles.id }).from(scoringProfiles).where(and(
        eq(scoringProfiles.id, input.correctionOfId), eq(scoringProfiles.participantId, participant.id),
      )).limit(1);
      if (!corrected) throw new ScoringProfileError("correction_not_found");
    }
    if (current && !current.effectiveTo) {
      await tx.update(scoringProfiles).set({ effectiveTo: now }).where(eq(scoringProfiles.id, current.id));
    }
    const [created] = await tx.insert(scoringProfiles).values({
      participantId: participant.id,
      version: (current?.version ?? 0) + 1,
      ageBand: input.ageBand,
      referenceCategory: input.referenceCategory,
      verifiedHeightCm: input.verifiedHeightCm,
      effectiveFrom: now,
      correctionOfId: input.correctionOfId,
      createdBy: actorId,
    }).returning({ id: scoringProfiles.id, version: scoringProfiles.version });
    if (!created) throw new Error("Scoring profile insert returned no row");
    await tx.insert(auditEvents).values({
      actorId,
      action: "scoring_profile.created",
      entityType: "scoring_profile",
      entityId: created.id,
      revision: 1,
      reason: input.reason,
      correlationId: input.correlationId,
      metadata: { groupId: input.groupId, participantId: participant.id, version: created.version },
    });
    return { id: created.id, version: created.version, effectiveFrom: now };
  });
}
