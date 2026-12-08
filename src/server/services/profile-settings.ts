import "server-only";

import { and, eq, max } from "drizzle-orm";
import { z } from "zod";

import { recordConsentInput, updateOwnProfileInput } from "@/contracts/profile";
import { db } from "@/server/db";
import { auditEvents, consentEvents, memberships, participants } from "@/server/db/schema";
import { env } from "@/server/env";
import { currentConsentDecisions } from "@/server/services/consent-state";
import { requestResumePull } from "@/server/services/device-connections";

export class ProfileSettingsError extends Error {
  constructor(readonly code: "inactive_membership" | "profile_not_found") {
    super(code);
    this.name = "ProfileSettingsError";
  }
}

export async function updateOwnProfile(userId: string, rawInput: z.input<typeof updateOwnProfileInput>) {
  const input = updateOwnProfileInput.parse(rawInput);
  return db.transaction(async (tx) => {
    const [profile] = await tx.select({
      id: participants.id, groupId: participants.groupId, membershipStatus: memberships.status,
    }).from(participants).innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId),
      eq(memberships.userId, participants.userId),
    )).where(eq(participants.userId, userId)).for("update").limit(1);
    if (!profile) throw new ProfileSettingsError("profile_not_found");
    if (profile.membershipStatus !== "active") throw new ProfileSettingsError("inactive_membership");

    await tx.update(participants).set({
      alias: input.alias,
      timeZone: input.timeZone,
      privacyPreset: input.privacyPreset,
    }).where(eq(participants.id, profile.id));
    const [revision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(
      eq(auditEvents.entityType, "participant"), eq(auditEvents.entityId, profile.id),
    ));
    await tx.insert(auditEvents).values({
      actorId: userId,
      action: "participant.settings_updated",
      entityType: "participant",
      entityId: profile.id,
      revision: Number(revision?.value ?? 0) + 1,
      reason: "participant_self_service",
      correlationId: input.correlationId,
      metadata: { groupId: profile.groupId, privacyPreset: input.privacyPreset },
    });
    return { participantId: profile.id, alias: input.alias, timeZone: input.timeZone, privacyPreset: input.privacyPreset };
  });
}

export async function recordOwnConsent(userId: string, rawInput: z.input<typeof recordConsentInput>, now = new Date()) {
  const input = recordConsentInput.parse(rawInput);
  return db.transaction(async (tx) => {
    const [profile] = await tx.select({
      id: participants.id, membershipStatus: memberships.status,
    }).from(participants).innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId),
      eq(memberships.userId, participants.userId),
    )).where(eq(participants.userId, userId)).for("update").limit(1);
    if (!profile) throw new ProfileSettingsError("profile_not_found");
    if (profile.membershipStatus !== "active") throw new ProfileSettingsError("inactive_membership");
    // Granting health-data consent after a withdrawal resumes wearable sync, which re-reads what the pause missed.
    if (input.purpose === "health_data_processing" && input.decision === "granted" && (await currentConsentDecisions(profile.id, tx)).health_data_processing !== "granted") {
      await requestResumePull(tx, profile.id, now);
    }
    const [event] = await tx.insert(consentEvents).values({
      participantId: profile.id,
      actorId: userId,
      purpose: input.purpose,
      noticeVersion: env.PRIVACY_NOTICE_VERSION,
      decision: input.decision,
      occurredAt: now,
    }).returning({ id: consentEvents.id, occurredAt: consentEvents.occurredAt });
    if (!event) throw new Error("Consent insert returned no row");
    return { ...event, purpose: input.purpose, decision: input.decision, noticeVersion: env.PRIVACY_NOTICE_VERSION };
  });
}
