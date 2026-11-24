import "server-only";

import { createHash, randomUUID } from "node:crypto";
import path from "node:path";

import { and, desc, eq, isNull, max } from "drizzle-orm";

import { authorizeResourceAccess } from "@/domain/auth/access-matrix";
import type { GroupRole } from "@/domain/auth/authorization";
import { latestConsentDecisions } from "@/domain/profiles/consent";
import { AccessError } from "@/server/auth/session-authorization";
import { db } from "@/server/db";
import { auditEvents, consentEvents, evidenceFiles, measurements, memberships, participants, roleGrants } from "@/server/db/schema";
import { env } from "@/server/env";
import { readPrivateFile, removePrivateFile, writePrivateFile } from "@/server/storage/private-files";

const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "text/csv"]);

export class EvidenceFileError extends Error {
  constructor(readonly code: "profile_not_found" | "inactive_membership" | "consent_required" | "invalid_file" | "file_too_large" | "invalid_measurement" | "not_found") {
    super(code);
    this.name = "EvidenceFileError";
  }
}

function sanitizeFileName(value: string): string {
  const cleaned = path.basename(value).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 180);
  return cleaned || "evidence-file";
}

function hasExpectedSignature(mediaType: string, bytes: Uint8Array): boolean {
  if (mediaType === "application/pdf") return Buffer.from(bytes.subarray(0, 5)).toString("ascii") === "%PDF-";
  if (mediaType === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
  if (mediaType === "image/png") return Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mediaType === "text/csv") return !bytes.includes(0) && new TextDecoder("utf-8", { fatal: true }).decode(bytes).length > 0;
  return false;
}

export async function storeOwnEvidenceFile(userId: string, input: { file: File; measurementId?: string; correlationId: string }) {
  if (!allowedTypes.has(input.file.type)) throw new EvidenceFileError("invalid_file");
  if (input.file.size <= 0) throw new EvidenceFileError("invalid_file");
  if (input.file.size > env.UPLOAD_MAX_BYTES) throw new EvidenceFileError("file_too_large");
  const bytes = new Uint8Array(await input.file.arrayBuffer());
  if (bytes.byteLength !== input.file.size || !hasExpectedSignature(input.file.type, bytes)) throw new EvidenceFileError("invalid_file");
  const storageKeyParts = [randomUUID(), randomUUID()] as const;
  const storageKey = storageKeyParts.join("/");
  const hash = createHash("sha256").update(bytes).digest("hex");
  await writePrivateFile(storageKey, bytes);

  try {
    return await db.transaction(async (tx) => {
      const [profile] = await tx.select({ id: participants.id, groupId: participants.groupId, status: memberships.status })
        .from(participants).innerJoin(memberships, and(
          eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId),
        )).where(eq(participants.userId, userId)).for("update").limit(1);
      if (!profile) throw new EvidenceFileError("profile_not_found");
      if (profile.status !== "active") throw new EvidenceFileError("inactive_membership");
      const decisions = await tx.select({ purpose: consentEvents.purpose, decision: consentEvents.decision })
        .from(consentEvents).where(and(
          eq(consentEvents.participantId, profile.id),
        )).orderBy(desc(consentEvents.occurredAt), desc(consentEvents.createdAt));
      const latest = new Map<string, string>();
      for (const decision of decisions) if (!latest.has(decision.purpose)) latest.set(decision.purpose, decision.decision);
      if (latest.get("health_data_processing") !== "granted" || latest.get("evidence_files") !== "granted") {
        throw new EvidenceFileError("consent_required");
      }
      if (input.measurementId) {
        const [measurement] = await tx.select({ id: measurements.id }).from(measurements).where(and(
          eq(measurements.id, input.measurementId), eq(measurements.participantId, profile.id),
        )).limit(1);
        if (!measurement) throw new EvidenceFileError("invalid_measurement");
      }
      const [created] = await tx.insert(evidenceFiles).values({
        groupId: profile.groupId,
        participantId: profile.id,
        measurementId: input.measurementId,
        storageKey,
        originalFileName: sanitizeFileName(input.file.name),
        mediaType: input.file.type,
        byteSize: bytes.byteLength,
        sha256: hash,
        createdBy: userId,
      }).returning({ id: evidenceFiles.id, createdAt: evidenceFiles.createdAt });
      if (!created) throw new Error("Evidence file insert returned no row");
      await tx.insert(auditEvents).values({
        actorId: userId,
        action: "evidence_file.uploaded",
        entityType: "evidence_file",
        entityId: created.id,
        revision: 1,
        reason: "participant_evidence_upload",
        correlationId: input.correlationId,
        metadata: { groupId: profile.groupId, participantId: profile.id, measurementId: input.measurementId ?? null, mediaType: input.file.type, byteSize: bytes.byteLength, sha256: hash },
      });
      return { id: created.id, fileName: sanitizeFileName(input.file.name), mediaType: input.file.type, byteSize: bytes.byteLength, sha256: hash, createdAt: created.createdAt };
    });
  } catch (error) {
    await removePrivateFile(storageKey);
    throw error;
  }
}

export async function loadEvidenceFile(actorId: string, fileId: string, correlationId: string) {
  return db.transaction(async (tx) => {
    const [file] = await tx.select().from(evidenceFiles).where(and(
      eq(evidenceFiles.id, fileId), eq(evidenceFiles.state, "available"),
    )).for("update").limit(1);
    if (!file) throw new EvidenceFileError("not_found");
    const [actorMembership] = await tx.select({ status: memberships.status }).from(memberships).where(and(
      eq(memberships.groupId, file.groupId), eq(memberships.userId, actorId),
    )).for("update").limit(1);
    const [actorParticipant] = await tx.select({ id: participants.id }).from(participants).where(and(
      eq(participants.groupId, file.groupId), eq(participants.userId, actorId),
    )).limit(1);
    const grants = await tx.select({ role: roleGrants.role }).from(roleGrants).where(and(
      eq(roleGrants.groupId, file.groupId), eq(roleGrants.userId, actorId), isNull(roleGrants.revokedAt),
    ));
    const decision = authorizeResourceAccess({
      membershipStatus: actorMembership?.status === "active" || actorMembership?.status === "removed" ? actorMembership.status : null,
      roles: grants.map(({ role }) => role as GroupRole),
      actorParticipantId: actorParticipant?.id,
      targetParticipantId: file.participantId,
    }, "evidence_files", "view");
    if (!decision.allowed) throw new AccessError("forbidden");
    if (decision.basis !== "self") {
      // Anyone other than the owner needs the owner's evidence-file consent to be currently granted.
      const events = await tx.select({ purpose: consentEvents.purpose, decision: consentEvents.decision, occurredAt: consentEvents.occurredAt })
        .from(consentEvents).where(eq(consentEvents.participantId, file.participantId))
        .orderBy(desc(consentEvents.createdAt)); // on an occurredAt tie the most recently recorded decision wins, as on upload
      if (latestConsentDecisions(events).evidence_files !== "granted") throw new AccessError("forbidden");
    }
    const bytes = await readPrivateFile(file.storageKey).catch(() => { throw new EvidenceFileError("not_found"); });
    if (createHash("sha256").update(bytes).digest("hex") !== file.sha256 || bytes.byteLength !== file.byteSize) {
      throw new EvidenceFileError("not_found");
    }
    const [revision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(
      eq(auditEvents.entityType, "evidence_file"), eq(auditEvents.entityId, file.id),
    ));
    await tx.insert(auditEvents).values({
      actorId,
      action: "evidence_file.downloaded",
      entityType: "evidence_file",
      entityId: file.id,
      revision: Number(revision?.value ?? 0) + 1,
      reason: decision.basis === "self" ? "participant_self_access" : "authorized_evidence_review",
      correlationId,
      metadata: { groupId: file.groupId, participantId: file.participantId, accessBasis: decision.basis },
    });
    return { bytes, fileName: file.originalFileName, mediaType: file.mediaType };
  });
}
