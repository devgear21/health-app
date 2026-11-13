import "server-only";

import { createHash } from "node:crypto";

import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { submitMeasurementInput } from "@/contracts/measurements";
import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";
import { reviewState } from "@/domain/evidence/review-policy";
import { db } from "@/server/db";
import { auditEvents, consentEvents, measurements, memberships, participants } from "@/server/db/schema";

import { largeChangeFlags } from "./previous-reading";

export class MeasurementSubmissionError extends Error {
  constructor(readonly code: "profile_not_found" | "inactive_membership" | "consent_required" | "invalid_correction" | "idempotency_conflict") {
    super(code);
    this.name = "MeasurementSubmissionError";
  }
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashPayload(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export async function submitOwnMeasurement(userId: string, rawInput: z.input<typeof submitMeasurementInput>) {
  const input = submitMeasurementInput.parse(rawInput);
  const normalized = normalizeManualMeasurement(input.measurement);
  const originalPayload = input.measurement;
  const payloadHash = hashPayload({
    measurement: input.measurement,
    capturedAt: input.capturedAt,
    sourceTimeZone: input.sourceTimeZone,
    method: input.method,
    deviceModel: input.deviceModel ?? null,
    supersedesId: input.supersedesId ?? null,
  });

  return db.transaction(async (tx) => {
    const [profile] = await tx.select({
      id: participants.id,
      groupId: participants.groupId,
      membershipStatus: memberships.status,
    }).from(participants).innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId),
      eq(memberships.userId, participants.userId),
    )).where(eq(participants.userId, userId)).for("update").limit(1);
    if (!profile) throw new MeasurementSubmissionError("profile_not_found");
    if (profile.membershipStatus !== "active") throw new MeasurementSubmissionError("inactive_membership");

    const [healthConsent] = await tx.select({ decision: consentEvents.decision }).from(consentEvents).where(and(
      eq(consentEvents.participantId, profile.id),
      eq(consentEvents.purpose, "health_data_processing"),
    )).orderBy(desc(consentEvents.occurredAt), desc(consentEvents.createdAt)).limit(1);
    if (healthConsent?.decision !== "granted") throw new MeasurementSubmissionError("consent_required");

    if (input.supersedesId) {
      const [corrected] = await tx.select({ id: measurements.id }).from(measurements).where(and(
        eq(measurements.id, input.supersedesId),
        eq(measurements.participantId, profile.id),
        eq(measurements.marker, input.measurement.marker),
      )).for("update").limit(1);
      if (!corrected) throw new MeasurementSubmissionError("invalid_correction");
      const [existingCorrection] = await tx.select({ id: measurements.id }).from(measurements)
        .where(eq(measurements.supersedesId, input.supersedesId)).limit(1);
      if (existingCorrection) throw new MeasurementSubmissionError("invalid_correction");
    }

    const flags = [...normalized.flags, ...await largeChangeFlags(tx, { participantId: profile.id, marker: normalized.marker, capturedAt: new Date(input.capturedAt), normalizedPayload: normalized.normalizedPayload, supersedesId: input.supersedesId })];
    const idempotencyKey = `manual:${profile.id}:${input.sourceEventId}`;
    const [created] = await tx.insert(measurements).values({
      groupId: profile.groupId,
      participantId: profile.id,
      marker: normalized.marker,
      source: "manual",
      sourceEventId: input.sourceEventId,
      payloadHash,
      originalPayload,
      originalUnit: input.measurement.unit,
      normalizedPayload: normalized.normalizedPayload,
      normalizationVersion: "manual-v1",
      intakeFlags: flags,
      capturedAt: new Date(input.capturedAt),
      sourceTimeZone: input.sourceTimeZone,
      method: input.method,
      deviceModel: input.deviceModel,
      provenance: "self_reported",
      createdBy: userId,
      idempotencyKey,
      supersedesId: input.supersedesId,
    }).onConflictDoNothing({ target: [measurements.groupId, measurements.idempotencyKey] })
      .returning({ id: measurements.id, createdAt: measurements.createdAt });

    if (!created) {
      const [existing] = await tx.select({ id: measurements.id, payloadHash: measurements.payloadHash, intakeFlags: measurements.intakeFlags }).from(measurements).where(and(
        eq(measurements.groupId, profile.groupId), eq(measurements.idempotencyKey, idempotencyKey),
      )).limit(1);
      if (existing?.payloadHash === payloadHash) return { id: existing.id, replay: true, status: reviewState({ latestDecision: null, flags: Array.isArray(existing.intakeFlags) ? existing.intakeFlags.map(String) : [] }) };
      throw new MeasurementSubmissionError("idempotency_conflict");
    }

    await tx.insert(auditEvents).values({
      actorId: userId,
      action: input.supersedesId ? "measurement.corrected" : "measurement.submitted",
      entityType: "measurement",
      entityId: created.id,
      revision: 1,
      reason: "participant_manual_entry",
      correlationId: input.correlationId,
      metadata: {
        groupId: profile.groupId,
        participantId: profile.id,
        marker: normalized.marker,
        source: "manual",
        supersedesId: input.supersedesId ?? null,
        intakeFlags: flags,
      },
    });
    return { id: created.id, replay: false, status: reviewState({ latestDecision: null, flags }), flags, createdAt: created.createdAt };
  });
}
