import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { resolveMarkerSources, type Provider } from "@/domain/integrations/marker-source";
import { db, type Tx } from "@/server/db";
import { deviceConnections, markerSources, participants } from "@/server/db/schema";
import { env } from "@/server/env";

type Reader = Tx | typeof db;

/** Providers whose env switch is on, in card order (ADR 0006: a provider's card only appears when it is on). */
export function enabledProviders(): Provider[] {
  return ([env.WHOOP_ENABLED && "whoop", env.APPLE_INGEST_ENABLED && "apple_hae"] as const).filter((provider): provider is Provider => Boolean(provider));
}

/**
 * Locks the participant row. Synced intake, manual entry and Marker Source changes all take this lock, so a sync never
 * sees half a switch or disconnect.
 */
export async function lockParticipant(tx: Tx, participantId: string): Promise<void> {
  await tx.select({ id: participants.id }).from(participants).where(eq(participants.id, participantId)).for("update");
}

/** A participant's live connections, saved choices, and the Marker Source each marker resolves to. */
export async function liveMarkerSourceState(reader: Reader, participantId: string) {
  const [live, choices] = await Promise.all([
    reader.select({ id: deviceConnections.id, provider: deviceConnections.provider, connectedAt: deviceConnections.connectedAt, lastSyncedAt: deviceConnections.lastSyncedAt, bodyFatCondition: deviceConnections.bodyFatCondition })
      .from(deviceConnections).where(and(eq(deviceConnections.participantId, participantId), isNull(deviceConnections.revokedAt))),
    reader.select({ marker: markerSources.marker, connectionId: markerSources.connectionId }).from(markerSources).where(eq(markerSources.participantId, participantId)),
  ]);
  return { live, choices, sources: resolveMarkerSources(live, choices) };
}
