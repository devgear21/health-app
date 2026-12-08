import "server-only";

import { randomUUID } from "node:crypto";

import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { providerInput, setMarkerSourceInput } from "@/contracts/devices";
import { manualPrefill, switchMarkerSource, syncedMarkers, type ManualPrefill, type Provider, type SyncedMarker } from "@/domain/integrations/marker-source";
import type { ConsentDecision, ConsentPurpose } from "@/domain/profiles/consent";
import { db, type Tx } from "@/server/db";
import { activeMemberScope } from "@/server/db/active-member";
import { recordAuditEvent } from "@/server/db/audit";
import { superseded } from "@/server/db/measurement-status";
import { deviceConnections, markerSources, measurements } from "@/server/db/schema";
import { liveMarkerSourceState, lockParticipant } from "@/server/integrations/marker-source-state";
import { releasedCredentialColumns, revokeAtProvider, revokeDepsFromEnv, type ProviderRevocation, type ReleasedCredentials, type RevokeDeps } from "@/server/integrations/revoke";
import { currentConsentDecisions } from "@/server/services/consent-state";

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
 * Sync resumes when health-data consent is granted after a withdrawal (spec "Consent"). Nothing was stored during the
 * pause, so each live WHOOP connection asks the worker for a 30-day pull; Apple's 30 days come when the participant
 * re-exports. Call inside the transaction that records the decision, before recording it, with the participant locked.
 */
export async function resumeSyncIfConsentRegranted(tx: Tx, participantId: string, change: { purpose: ConsentPurpose; decision: ConsentDecision }, now: Date): Promise<void> {
  if (change.purpose !== "health_data_processing" || change.decision !== "granted") return;
  if ((await currentConsentDecisions(participantId, tx)).health_data_processing === "granted") return;
  await tx.update(deviceConnections).set({ backfillRequestedAt: now })
    .where(and(eq(deviceConnections.participantId, participantId), eq(deviceConnections.provider, "whoop"), isNull(deviceConnections.revokedAt)));
}

/** A connection that was just closed, with the credentials it held, for revoking at the provider after commit. */
export type ClosedConnection = { id: string; participantId: string } & ReleasedCredentials;

/**
 * Closes a participant's live connections, all of them or one provider's: `revokedAt` set, credentials cleared, Marker
 * Sources removed. The rows and the measurements they brought stay. Call with the participant locked, then pass what
 * it returns to revokeClosedConnections once the transaction has committed.
 */
export async function closeLiveConnections(tx: Tx, participantId: string, provider?: Provider, now = new Date()): Promise<ClosedConnection[]> {
  const closing = await tx.select({ id: deviceConnections.id, participantId: deviceConnections.participantId, ...releasedCredentialColumns }).from(deviceConnections)
    .where(and(eq(deviceConnections.participantId, participantId), isNull(deviceConnections.revokedAt), provider ? eq(deviceConnections.provider, provider) : undefined));
  if (!closing.length) return [];
  const ids = closing.map((connection) => connection.id);
  await tx.update(deviceConnections).set({
    revokedAt: now, accessTokenCiphertext: null, refreshTokenCiphertext: null, accessTokenExpiresAt: null, appleIngestTokenHash: null,
  }).where(inArray(deviceConnections.id, ids));
  await tx.delete(markerSources).where(inArray(markerSources.connectionId, ids));
  return closing as ClosedConnection[];
}

/**
 * Revokes closed connections' grants at their providers, best effort, and audits each outcome. Runs after the closing
 * transaction commits, so a rollback never leaves a grant revoked behind a connection that stayed open.
 */
export async function revokeClosedConnections(
  closed: readonly ClosedConnection[], deps: RevokeDeps, audit: { actorId: string; reason: string; correlationId: string; groupId?: string },
): Promise<ProviderRevocation[]> {
  const outcomes: ProviderRevocation[] = [];
  for (const connection of closed) {
    const revocation = await revokeAtProvider(connection, deps);
    outcomes.push(revocation);
    await db.transaction((tx) => recordAuditEvent(tx, {
      actorId: audit.actorId, action: "device_connection.provider_revoked", entityType: "device_connection", entityId: connection.id, reason: audit.reason, correlationId: audit.correlationId,
      metadata: { ...(audit.groupId ? { groupId: audit.groupId } : {}), participantId: connection.participantId, provider: connection.provider, revocation },
    }));
  }
  return outcomes;
}

/**
 * Disconnects a provider: no new Synced Measurements arrive, its credentials are cleared and its markers lose it as
 * their Marker Source. Measurements already received are kept. Once that has committed, the grant is revoked at the
 * provider, best effort; the answer says whether the provider confirmed.
 */
export async function disconnectOwnDevice(userId: string, requestedProvider: string, deps: RevokeDeps = revokeDepsFromEnv()): Promise<{ revocation: ProviderRevocation }> {
  const provider = providerInput.parse(requestedProvider);
  const { participantId } = await scopeOf(userId);
  const correlationId = randomUUID();
  const closed = await db.transaction(async (tx) => {
    await lockParticipant(tx, participantId);
    const [connection] = await closeLiveConnections(tx, participantId, provider);
    if (!connection) throw new DeviceConnectionError("not_connected");
    await recordAuditEvent(tx, {
      actorId: userId, action: "device_connection.disconnected", entityType: "device_connection", entityId: connection.id, reason: "participant_choice", correlationId,
      metadata: { participantId, provider },
    });
    return connection;
  });
  const [revocation] = await revokeClosedConnections([closed], deps, { actorId: userId, reason: "participant_choice", correlationId });
  return { revocation: revocation! };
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
