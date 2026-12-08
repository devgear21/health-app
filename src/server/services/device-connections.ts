import "server-only";

import { randomUUID } from "node:crypto";

import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { providerInput, setMarkerSourceInput } from "@/contracts/devices";
import { manualPrefill, resolveMarkerSources, switchMarkerSource, syncedMarkers, type ManualPrefill, type Provider, type SyncedMarker } from "@/domain/integrations/marker-source";
import { db, type Tx } from "@/server/db";
import { activeMemberScope } from "@/server/db/active-member";
import { recordAuditEvent } from "@/server/db/audit";
import { deviceConnections, markerSources, measurements, participants } from "@/server/db/schema";

type Reader = Tx | typeof db;

export class DeviceConnectionError extends Error {
  constructor(readonly code: "not_a_member" | "not_connected" | "cannot_supply") {
    super(code);
    this.name = "DeviceConnectionError";
  }
}

export type OwnDevice = {
  provider: Provider;
  connection: null | { id: string; connectedAt: Date; lastSyncedAt: Date | null; bodyFatCondition: string };
  /** The markers this connection is the Marker Source for, in marker order. */
  supplies: SyncedMarker[];
};

async function scopeOf(userId: string) {
  const scope = await activeMemberScope(userId);
  if (!scope) throw new DeviceConnectionError("not_a_member");
  return scope;
}

async function liveState(reader: Reader, participantId: string) {
  const [live, choices] = await Promise.all([
    reader.select({ id: deviceConnections.id, provider: deviceConnections.provider, connectedAt: deviceConnections.connectedAt, lastSyncedAt: deviceConnections.lastSyncedAt, bodyFatCondition: deviceConnections.bodyFatCondition })
      .from(deviceConnections).where(and(eq(deviceConnections.participantId, participantId), isNull(deviceConnections.revokedAt))),
    reader.select({ marker: markerSources.marker, connectionId: markerSources.connectionId }).from(markerSources).where(eq(markerSources.participantId, participantId)),
  ]);
  return { live, choices, sources: resolveMarkerSources(live, choices) };
}

/** One entry per enabled provider, in the order given: its live connection (if any) and the markers it supplies. */
export async function ownDevices(userId: string, enabled: readonly Provider[]): Promise<OwnDevice[]> {
  const { participantId } = await scopeOf(userId);
  const { live, sources } = await liveState(db, participantId);
  return enabled.map((provider) => {
    const connection = live.find((row) => row.provider === provider);
    return {
      provider,
      connection: connection ? { id: connection.id, connectedAt: connection.connectedAt, lastSyncedAt: connection.lastSyncedAt, bodyFatCondition: connection.bodyFatCondition } : null,
      supplies: connection ? syncedMarkers.filter((marker) => sources[marker] === connection.id) : [],
    };
  });
}

/** Makes a provider the Marker Source for a marker. Moving it restarts the marker's baseline, which the caller warns about. */
export async function setOwnMarkerSource(userId: string, rawInput: z.input<typeof setMarkerSourceInput>): Promise<{ baselineRestarts: boolean }> {
  const input = setMarkerSourceInput.parse(rawInput);
  const { participantId } = await scopeOf(userId);
  return db.transaction(async (tx) => {
    // Same lock as the synced intake, so a sync never sees half a switch.
    await tx.select({ id: participants.id }).from(participants).where(eq(participants.id, participantId)).for("update");
    const { live, choices } = await liveState(tx, participantId);
    const target = live.find((connection) => connection.provider === input.provider);
    const decision = switchMarkerSource(live, choices, input.marker, target?.id ?? "");
    if (!decision.ok) throw new DeviceConnectionError(decision.reason);
    await tx.insert(markerSources).values({ participantId, marker: input.marker, connectionId: target!.id })
      .onConflictDoUpdate({ target: [markerSources.participantId, markerSources.marker], set: { connectionId: target!.id, updatedAt: new Date() } });
    if (decision.baselineRestarts) {
      await recordAuditEvent(tx, {
        actorId: userId, action: "marker_source.changed", entityType: "device_connection", entityId: target!.id, reason: "participant_choice", correlationId: randomUUID(),
        metadata: { participantId, marker: input.marker, provider: input.provider },
      });
    }
    return { baselineRestarts: decision.baselineRestarts };
  });
}

/**
 * Disconnects a provider: no new Synced Measurements arrive and its credentials are cleared. Measurements already
 * received are kept. Revoking the token at the provider itself belongs to that provider's adapter.
 */
export async function disconnectOwnDevice(userId: string, rawProvider: Provider): Promise<void> {
  const provider = providerInput.parse(rawProvider);
  const { participantId } = await scopeOf(userId);
  await db.transaction(async (tx) => {
    await tx.select({ id: participants.id }).from(participants).where(eq(participants.id, participantId)).for("update");
    const [connection] = await tx.update(deviceConnections).set({
      revokedAt: new Date(), accessTokenCiphertext: null, refreshTokenCiphertext: null, accessTokenExpiresAt: null, appleIngestTokenHash: null,
    }).where(and(eq(deviceConnections.participantId, participantId), eq(deviceConnections.provider, provider), isNull(deviceConnections.revokedAt)))
      .returning({ id: deviceConnections.id });
    if (!connection) throw new DeviceConnectionError("not_connected");
    await tx.delete(markerSources).where(eq(markerSources.connectionId, connection.id));
    await recordAuditEvent(tx, {
      actorId: userId, action: "device_connection.disconnected", entityType: "device_connection", entityId: connection.id, reason: "participant_choice", correlationId: randomUUID(),
      metadata: { participantId, provider },
    });
  });
}

/** What the manual form pre-fills for a marker that has a Marker Source, or null when no connection supplies it. */
export async function markerSourcePrefill(participantId: string, marker: SyncedMarker): Promise<{ provider: Provider; prefill: ManualPrefill } | null> {
  const { live, sources } = await liveState(db, participantId);
  const provider = live.find((connection) => connection.id === sources[marker])?.provider;
  if (!provider) return null;
  const [latest] = await db.select({ deviceModel: measurements.deviceModel }).from(measurements)
    .where(and(eq(measurements.participantId, participantId), eq(measurements.marker, marker), eq(measurements.source, provider)))
    .orderBy(desc(measurements.capturedAt)).limit(1);
  return { provider, prefill: manualPrefill(provider, marker, latest?.deviceModel ?? null) };
}
