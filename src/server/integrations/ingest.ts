import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { measurement as measurementSchema, type MeasurementPayload } from "@/contracts/measurements";
import { normalizeManualMeasurement, type NormalizedManualMeasurement } from "@/domain/evidence/manual-normalization";
import { checkSyncedMethod, isSyncedMarker, type Provider } from "@/domain/integrations/marker-source";
import { db, type Tx } from "@/server/db";
import { auditEvents, deviceConnections, measurements, memberships, participants } from "@/server/db/schema";
import { liveMarkerSourceState, lockParticipant } from "@/server/integrations/marker-source-state";
import { currentConsentDecisions } from "@/server/services/consent-state";
import { largeChangeFlags } from "@/server/services/previous-reading";
import { hashPayload } from "@/server/services/submit-measurement";

/** One provider-neutral measurement from a provider adapter. `sourceRecordId` must be stable per provider record. */
export type SyncedMeasurement = {
  sourceRecordId: string;
  measurement: MeasurementPayload;
  capturedAt: string;
  method: string;
  deviceModel: string;
  /** Raw provider details worth keeping, such as the Apple source name. Stored, never scored. */
  sourcePayload?: Record<string, unknown>;
};

export type IngestOutcome = "stored" | "corrected" | "replay" | "not_marker_source" | "method_rejected" | "invalid";
export type IngestItemResult = { sourceRecordId: string; outcome: IngestOutcome; measurementId?: string };
/** `paused`: health-data consent is not granted. `inactive`: the membership has ended. Nothing is stored for either. */
export type IngestResult = { status: "ok"; results: IngestItemResult[] } | { status: "paused" | "inactive" | "disconnected" };

const provenanceFor: Record<Provider, "verified_import" | "self_reported"> = { whoop: "verified_import", apple_hae: "self_reported" };
const isoDateTime = z.string().datetime({ offset: true });

/** Stops a whole batch: the connection, membership or consent no longer allows syncing. */
class IngestHalt extends Error {
  constructor(readonly status: "paused" | "inactive" | "disconnected") { super(status); }
}

/**
 * The one intake for Synced Measurements (ADR 0006). Each item is checked against the participant's Marker Source and
 * the per-marker method rule, then goes through the manual intake's normalisation, large-change flags and consent check.
 * A rescore of a record already received becomes a Correction of the latest measurement in its chain.
 */
export async function ingestSyncedMeasurements(connectionId: string, items: readonly SyncedMeasurement[]): Promise<IngestResult> {
  const results: IngestItemResult[] = [];
  try {
    // Checked up front too, so an empty batch cannot report a sync that consent or a disconnect forbids.
    await db.transaction((tx) => syncingAllowed(tx, connectionId));
    for (const item of items) results.push(await db.transaction((tx) => ingestOne(tx, connectionId, item)));
  } catch (error) {
    if (error instanceof IngestHalt) return { status: error.status };
    throw error;
  }
  await db.update(deviceConnections).set({ lastSyncedAt: new Date() }).where(eq(deviceConnections.id, connectionId));
  return { status: "ok", results };
}

/** Locks the participant and throws IngestHalt unless the connection is live, the membership active and consent granted. */
async function syncingAllowed(tx: Tx, connectionId: string) {
  const [connection] = await tx.select({ id: deviceConnections.id, provider: deviceConnections.provider, participantId: deviceConnections.participantId, revokedAt: deviceConnections.revokedAt, bodyFatCondition: deviceConnections.bodyFatCondition })
    .from(deviceConnections).where(eq(deviceConnections.id, connectionId)).limit(1);
  if (!connection || connection.revokedAt) throw new IngestHalt("disconnected");
  await lockParticipant(tx, connection.participantId);
  const [profile] = await tx.select({ id: participants.id, groupId: participants.groupId, timeZone: participants.timeZone, membershipStatus: memberships.status })
    .from(participants).innerJoin(memberships, and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId)))
    .where(eq(participants.id, connection.participantId)).limit(1);
  if (!profile || profile.membershipStatus !== "active") throw new IngestHalt("inactive");
  if ((await currentConsentDecisions(profile.id, tx)).health_data_processing !== "granted") throw new IngestHalt("paused");
  return { connection, profile };
}

async function ingestOne(tx: Tx, connectionId: string, item: SyncedMeasurement): Promise<IngestItemResult> {
  const result = (outcome: IngestOutcome, measurementId?: string): IngestItemResult => ({ sourceRecordId: item.sourceRecordId, outcome, ...(measurementId ? { measurementId } : {}) });
  const { connection, profile } = await syncingAllowed(tx, connectionId);

  const parsed = measurementSchema.safeParse(item.measurement);
  if (!parsed.success || !isoDateTime.safeParse(item.capturedAt).success) return result("invalid");
  // Apple body fat carries the condition the participant set once on the connection.
  const payload: MeasurementPayload = parsed.data.marker === "body_fat" ? { ...parsed.data, conditionKey: parsed.data.conditionKey ?? connection.bodyFatCondition } : parsed.data;
  const marker = payload.marker;

  const { sources } = await liveMarkerSourceState(tx, profile.id);
  if (!isSyncedMarker(marker) || sources[marker] !== connection.id) return result("not_marker_source");
  if (!checkSyncedMethod(connection.provider, marker, item.method, item.deviceModel)) return result("method_rejected");

  let normalized: NormalizedManualMeasurement;
  try { normalized = normalizeManualMeasurement(payload); } catch (error) {
    if (error instanceof RangeError) return result("invalid");
    throw error;
  }

  const provider = connection.provider;
  const capturedAt = new Date(item.capturedAt);
  const payloadHash = hashPayload({ measurement: payload, capturedAt: capturedAt.toISOString(), method: item.method, deviceModel: item.deviceModel });
  const keyFor = (sourceEventId: string) => `${provider}:${profile.id}:${sourceEventId}`;

  // A record seen before is a replay when this provider last sent it unchanged; otherwise it corrects the chain's latest
  // measurement, which may be the participant's own manual correction.
  const chain = await recordChain(tx, profile.groupId, keyFor(item.sourceRecordId));
  let sourceEventId = item.sourceRecordId;
  let supersedesId: string | undefined;
  if (chain.length) {
    const lastFromProvider = chain.filter((row) => row.source === provider).at(-1);
    if (lastFromProvider?.payloadHash === payloadHash) return result("replay", lastFromProvider.id);
    supersedesId = chain.at(-1)!.id;
    sourceEventId = `${item.sourceRecordId}:rescore:${chain.length}`;
  }

  const flags = [...normalized.flags, ...await largeChangeFlags(tx, { participantId: profile.id, marker, capturedAt, normalizedPayload: normalized.normalizedPayload, supersedesId })];
  const service = `integration:${provider}`;
  const [created] = await tx.insert(measurements).values({
    groupId: profile.groupId,
    participantId: profile.id,
    marker,
    source: provider,
    sourceEventId,
    payloadHash,
    originalPayload: item.sourcePayload ? { ...payload, sourcePayload: item.sourcePayload } : payload,
    originalUnit: payload.unit,
    normalizedPayload: normalized.normalizedPayload,
    normalizationVersion: "manual-v1",
    intakeFlags: flags,
    capturedAt,
    sourceTimeZone: profile.timeZone,
    method: item.method,
    deviceModel: item.deviceModel,
    provenance: provenanceFor[provider],
    createdByService: service,
    idempotencyKey: keyFor(sourceEventId),
    supersedesId,
  }).returning({ id: measurements.id });

  await tx.insert(auditEvents).values({
    serviceIdentity: service,
    action: supersedesId ? "measurement.corrected" : "measurement.submitted",
    entityType: "measurement",
    entityId: created!.id,
    revision: 1,
    reason: supersedesId ? "device_sync_rescore" : "device_sync",
    correlationId: randomUUID(),
    metadata: { groupId: profile.groupId, participantId: profile.id, marker, source: provider, connectionId: connection.id, supersedesId: supersedesId ?? null, intakeFlags: flags },
  });
  return result(supersedesId ? "corrected" : "stored", created!.id);
}

/** The measurement stored under a key, then each Correction of it in order. */
async function recordChain(tx: Tx, groupId: string, idempotencyKey: string) {
  const columns = { id: measurements.id, source: measurements.source, payloadHash: measurements.payloadHash };
  const [first] = await tx.select(columns).from(measurements).where(and(eq(measurements.groupId, groupId), eq(measurements.idempotencyKey, idempotencyKey))).limit(1);
  const chain = first ? [first] : [];
  for (let current = first; current;) {
    const [next] = await tx.select(columns).from(measurements).where(eq(measurements.supersedesId, current.id)).limit(1);
    if (next) chain.push(next);
    current = next;
  }
  return chain;
}
