import "server-only";

import { randomUUID } from "node:crypto";

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { providerInput, setMarkerSourceInput } from "@/contracts/devices";
import { manualPrefill, switchMarkerSource, syncedMarkers, type ManualPrefill, type Provider, type SyncedMarker } from "@/domain/integrations/marker-source";
import { db, type Tx } from "@/server/db";
import { activeMemberScope } from "@/server/db/active-member";
import { recordAuditEvent } from "@/server/db/audit";
import { superseded } from "@/server/db/measurement-status";
import { deviceConnections, markerSources, measurements } from "@/server/db/schema";
import { liveMarkerSourceState, lockParticipant } from "@/server/integrations/marker-source-state";
import { revokeAtProvider, revokeDepsFromEnv, type ProviderRevocation, type RevokeDeps } from "@/server/integrations/revoke";

export type DeviceConnectionErrorCode = "not_a_member" | "not_connected" | "cannot_supply";

export class DeviceConnectionError extends Error {
  constructor(readonly code: DeviceConnectionErrorCode) {
    super(code);
    this.name = "DeviceConnectionError";
  }
}

/** The HTTP status a route answers a device refusal with. */
export function deviceConnectionErrorStatus(code: DeviceConnectionErrorCode): number {
  return code === "not_a_member" ? 403 : 409;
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

/** One entry per enabled provider, in the order given: its live connection (if any) and the markers it supplies. */
export async function ownDevices(userId: string, enabled: readonly Provider[]): Promise<OwnDevice[]> {
  const { participantId } = await scopeOf(userId);
  const { live, sources } = await liveMarkerSourceState(db, participantId);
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
    await lockParticipant(tx, participantId);
    const { live, choices } = await liveMarkerSourceState(tx, participantId);
    const target = live.find((connection) => connection.provider === input.provider);
    const decision = switchMarkerSource(live, choices, input.marker, target?.id ?? "");
    if (!decision.ok) throw new DeviceConnectionError(decision.reason);
    await tx.insert(markerSources).values({ participantId, marker: input.marker, connectionId: target!.id })
      .onConflictDoUpdate({ target: [markerSources.participantId, markerSources.marker], set: { connectionId: target!.id, updatedAt: new Date() } });
    if (decision.baselineRestarts) {
      // The new source's last 30 days come in: WHOOP's via the worker's backfill, Apple's when the participant re-exports.
      if (input.provider === "whoop") await tx.update(deviceConnections).set({ backfillRequestedAt: new Date() }).where(eq(deviceConnections.id, target!.id));
      await recordAuditEvent(tx, {
        actorId: userId, action: "marker_source.changed", entityType: "device_connection", entityId: target!.id, reason: "participant_choice", correlationId: randomUUID(),
        metadata: { participantId, marker: input.marker, provider: input.provider },
      });
    }
    return { baselineRestarts: decision.baselineRestarts };
  });
}

/**
 * Sync resumes after health-data consent is granted again (spec "Consent"). Nothing was stored during the pause, so each
 * live WHOOP connection asks the worker for a 30-day pull; Apple's 30 days come when the participant re-exports.
 * Call inside the transaction that records the grant, with the participant locked.
 */
export async function requestResumePull(tx: Tx, participantId: string, now: Date): Promise<void> {
  await tx.update(deviceConnections).set({ backfillRequestedAt: now })
    .where(and(eq(deviceConnections.participantId, participantId), eq(deviceConnections.provider, "whoop"), isNull(deviceConnections.revokedAt)));
}

/**
 * Disconnects a provider: no new Synced Measurements arrive, its credentials are cleared and its markers lose it as
 * their Marker Source. Measurements already received are kept. Once that has committed, the WHOOP grant is revoked at
 * WHOOP, best effort; the answer says whether the provider confirmed.
 */
export async function disconnectOwnDevice(userId: string, requestedProvider: string, deps: RevokeDeps = revokeDepsFromEnv()): Promise<{ provider: ProviderRevocation }> {
  const provider = providerInput.parse(requestedProvider);
  const { participantId } = await scopeOf(userId);
  const released = await db.transaction(async (tx) => {
    await lockParticipant(tx, participantId);
    const live = and(eq(deviceConnections.participantId, participantId), eq(deviceConnections.provider, provider), isNull(deviceConnections.revokedAt));
    const [tokens] = await tx.select({ id: deviceConnections.id, accessTokenCiphertext: deviceConnections.accessTokenCiphertext, refreshTokenCiphertext: deviceConnections.refreshTokenCiphertext, accessTokenExpiresAt: deviceConnections.accessTokenExpiresAt })
      .from(deviceConnections).where(live).limit(1);
    if (!tokens) throw new DeviceConnectionError("not_connected");
    await tx.update(deviceConnections).set({
      revokedAt: new Date(), accessTokenCiphertext: null, refreshTokenCiphertext: null, accessTokenExpiresAt: null, appleIngestTokenHash: null,
    }).where(eq(deviceConnections.id, tokens.id));
    await tx.delete(markerSources).where(eq(markerSources.connectionId, tokens.id));
    await recordAuditEvent(tx, {
      actorId: userId, action: "device_connection.disconnected", entityType: "device_connection", entityId: tokens.id, reason: "participant_choice", correlationId: randomUUID(),
      metadata: { participantId, provider },
    });
    return { provider, ...tokens };
  });
  return { provider: await revokeAtProvider(released, deps) };
}

/**
 * What the manual form pre-fills for a marker that has a Marker Source, or null when no connection supplies it.
 * Takes the participant id because the measurement page has already scoped the signed-in member.
 */
export async function markerSourcePrefill(participantId: string, marker: SyncedMarker): Promise<{ provider: Provider; prefill: ManualPrefill } | null> {
  const { live, sources } = await liveMarkerSourceState(db, participantId);
  const provider = live.find((connection) => connection.id === sources[marker])?.provider;
  if (!provider) return null;
  const [latest] = await db.select({ deviceModel: measurements.deviceModel }).from(measurements)
    .where(and(eq(measurements.participantId, participantId), eq(measurements.marker, marker), eq(measurements.source, provider), sql`not ${superseded(measurements.id)}`))
    .orderBy(desc(measurements.capturedAt)).limit(1);
  return { provider, prefill: manualPrefill(provider, marker, latest?.deviceModel ?? null) };
}
