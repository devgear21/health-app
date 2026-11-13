import "server-only";

import { createHash } from "node:crypto";

import { and, desc, eq } from "drizzle-orm";

import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";
import { parseStructuredMeasurementCsv, StructuredImportError } from "@/domain/imports/structured-csv";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { auditEvents, consentEvents, importBatches, importRows, measurements, participants } from "@/server/db/schema";

import { largeChangeFlags } from "./previous-reading";

type RowErrorCode = "participant_not_found" | "inactive_participant" | "consent_required" | "idempotency_conflict" | "persistence_error";

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

function payloadHash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export async function importStructuredMeasurements(actorId: string, input: {
  groupId: string;
  content: string;
  correlationId: string;
}) {
  await requireActorGroupAction(actorId, input.groupId, "manage_imports");
  const parsed = parseStructuredMeasurementCsv(input.content);

  const [createdBatch] = await db.insert(importBatches).values({
    groupId: input.groupId,
    source: "structured_csv",
    schemaVersion: parsed.schemaVersion,
    fileHash: parsed.fileHash,
    totalRows: parsed.rows.length + parsed.failures.length,
    submittedBy: actorId,
    correlationId: input.correlationId,
  }).onConflictDoNothing({ target: [importBatches.groupId, importBatches.source, importBatches.fileHash] }).returning({ id: importBatches.id });

  if (!createdBatch) {
    const [existing] = await db.select().from(importBatches).where(and(
      eq(importBatches.groupId, input.groupId),
      eq(importBatches.source, "structured_csv"),
      eq(importBatches.fileHash, parsed.fileHash),
    )).limit(1);
    return { ...existing, replay: true as const };
  }

  await db.insert(auditEvents).values({
    actorId,
    action: "import.started",
    entityType: "import_batch",
    entityId: createdBatch.id,
    revision: 1,
    reason: "structured_csv_v1",
    correlationId: input.correlationId,
    metadata: { groupId: input.groupId, schemaVersion: parsed.schemaVersion, fileHash: parsed.fileHash, totalRows: parsed.rows.length + parsed.failures.length },
  });

  if (parsed.failures.length > 0) {
    await db.insert(importRows).values(parsed.failures.map((failure) => ({
      batchId: createdBatch.id,
      line: failure.line,
      state: "failed",
      errorCode: failure.code,
    })));
  }

  let imported = 0;
  let replayed = 0;
  let failed = parsed.failures.length;
  for (const row of parsed.rows) {
    try {
      const outcome = await db.transaction(async (tx) => {
        const [participant] = await tx.select({ id: participants.id, status: participants.participationStatus }).from(participants).where(and(
          eq(participants.id, row.participantId), eq(participants.groupId, input.groupId),
        )).limit(1);
        if (!participant) return { error: "participant_not_found" as RowErrorCode };
        if (participant.status !== "active") return { error: "inactive_participant" as RowErrorCode };
        const [consent] = await tx.select({ decision: consentEvents.decision }).from(consentEvents).where(and(
          eq(consentEvents.participantId, participant.id), eq(consentEvents.purpose, "health_data_processing"),
        )).orderBy(desc(consentEvents.occurredAt), desc(consentEvents.createdAt)).limit(1);
        if (consent?.decision !== "granted") return { error: "consent_required" as RowErrorCode };

        const normalized = normalizeManualMeasurement(row.input.measurement);
        const hash = payloadHash({ participantId: participant.id, ...row.input });
        const idempotencyKey = `structured_csv:${participant.id}:${row.sourceEventId}`;
        const flags = [...normalized.flags, ...await largeChangeFlags(tx, { participantId: participant.id, marker: normalized.marker, capturedAt: new Date(row.input.capturedAt), normalizedPayload: normalized.normalizedPayload })];
        const [measurement] = await tx.insert(measurements).values({
          groupId: input.groupId,
          participantId: participant.id,
          marker: normalized.marker,
          source: "structured_csv",
          sourceEventId: row.sourceEventId,
          payloadHash: hash,
          originalPayload: row.input.measurement,
          originalUnit: row.input.measurement.unit,
          normalizedPayload: normalized.normalizedPayload,
          normalizationVersion: "structured-csv-v1",
          intakeFlags: flags,
          capturedAt: new Date(row.input.capturedAt),
          sourceTimeZone: row.input.sourceTimeZone,
          method: row.input.method,
          deviceModel: row.input.deviceModel,
          provenance: "verified_import",
          createdBy: actorId,
          idempotencyKey,
        }).onConflictDoNothing({ target: [measurements.groupId, measurements.idempotencyKey] }).returning({ id: measurements.id });
        if (!measurement) {
          const [existing] = await tx.select({ id: measurements.id, payloadHash: measurements.payloadHash }).from(measurements).where(and(
            eq(measurements.groupId, input.groupId), eq(measurements.idempotencyKey, idempotencyKey),
          )).limit(1);
          if (existing?.payloadHash !== hash) return { error: "idempotency_conflict" as RowErrorCode };
          return { id: existing.id, replay: true as const };
        }
        await tx.insert(auditEvents).values({
          actorId,
          action: "measurement.imported",
          entityType: "measurement",
          entityId: measurement.id,
          revision: 1,
          reason: "structured_csv_v1",
          correlationId: input.correlationId,
          metadata: { groupId: input.groupId, participantId: participant.id, batchId: createdBatch.id, line: row.line, source: "structured_csv", provenance: "verified_import", intakeFlags: flags },
        });
        return { id: measurement.id, replay: false as const };
      });

      if ("error" in outcome) {
        failed += 1;
        await db.insert(importRows).values({ batchId: createdBatch.id, line: row.line, sourceEventId: row.sourceEventId, state: "failed", errorCode: outcome.error });
      } else {
        if (outcome.replay) replayed += 1; else imported += 1;
        await db.insert(importRows).values({ batchId: createdBatch.id, line: row.line, sourceEventId: row.sourceEventId, state: outcome.replay ? "replayed" : "imported", measurementId: outcome.id });
      }
    } catch {
      failed += 1;
      await db.insert(importRows).values({ batchId: createdBatch.id, line: row.line, sourceEventId: row.sourceEventId, state: "failed", errorCode: "persistence_error" });
    }
  }

  const state = failed > 0 ? "completed_with_errors" : "completed";
  const [completed] = await db.update(importBatches).set({ importedRows: imported, replayedRows: replayed, failedRows: failed, state, completedAt: new Date() }).where(eq(importBatches.id, createdBatch.id)).returning();
  await db.insert(auditEvents).values({
    actorId,
    action: "import.completed",
    entityType: "import_batch",
    entityId: createdBatch.id,
    revision: 2,
    reason: state,
    correlationId: input.correlationId,
    metadata: { groupId: input.groupId, importedRows: imported, replayedRows: replayed, failedRows: failed },
  });
  return { ...completed, replay: false as const };
}

export { StructuredImportError };
