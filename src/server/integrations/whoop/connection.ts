import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/server/db";
import { activeMemberScope } from "@/server/db/active-member";
import { recordAuditEvent } from "@/server/db/audit";
import { deviceConnections } from "@/server/db/schema";
import { env } from "@/server/env";
import { ingestDailyValues, ingestSyncedMeasurements, syncingStatus, type IngestHaltStatus } from "@/server/integrations/ingest";
import { lockParticipant } from "@/server/integrations/marker-source-state";
import { decryptToken, encryptToken } from "@/server/integrations/token-crypto";
import { whoopApi } from "@/server/integrations/whoop/client";
import { mapWhoopRecoveries, mapWhoopSleeps } from "@/server/integrations/whoop/map";
import { exchangeCode, refreshTokens, type WhoopOAuthConfig, type WhoopTokens } from "@/server/integrations/whoop/oauth";

/** What a WHOOP connect or sync needs from outside: the app's credentials, the token key, and (in tests) a fake WHOOP. */
export type WhoopDeps = {
  config: WhoopOAuthConfig;
  tokenKey: string;
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<unknown>;
  now?: () => Date;
};

/** The production dependencies, or null while WHOOP is switched off. The env schema requires every value once it is on. */
export function whoopDepsFromEnv(): WhoopDeps | null {
  const { WHOOP_ENABLED, WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET, WHOOP_REDIRECT_URI, WEARABLE_TOKEN_KEY } = env;
  if (!WHOOP_ENABLED || !WHOOP_CLIENT_ID || !WHOOP_CLIENT_SECRET || !WHOOP_REDIRECT_URI || !WEARABLE_TOKEN_KEY) return null;
  return { config: { clientId: WHOOP_CLIENT_ID, clientSecret: WHOOP_CLIENT_SECRET, redirectUri: WHOOP_REDIRECT_URI }, tokenKey: WEARABLE_TOKEN_KEY };
}

const sealed = (tokens: WhoopTokens, tokenKey: string) => ({
  accessTokenCiphertext: encryptToken(tokens.accessToken, tokenKey),
  refreshTokenCiphertext: encryptToken(tokens.refreshToken, tokenKey),
  accessTokenExpiresAt: tokens.expiresAt,
});

function isLiveExternalUserConflict(error: unknown): boolean {
  const candidate = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const cause = candidate.cause ?? candidate;
  return cause.code === "23505" && cause.constraint === "device_connection_live_external_user";
}

export type ConnectWhoopResult = "connected" | "not_a_member" | "account_in_use";

/**
 * Finishes the OAuth round trip for the signed-in user: exchanges the code, learns the WHOOP user id, and stores the
 * sealed tokens. Reconnecting keeps the same connection (so Marker Source choices survive) with fresh tokens. Either
 * way a 30-day pull is requested, which the worker carries out.
 */
export async function connectWhoop(userId: string, code: string, deps: WhoopDeps): Promise<ConnectWhoopResult> {
  const scope = await activeMemberScope(userId);
  if (!scope) return "not_a_member";
  const http = { fetch: deps.fetch, now: deps.now?.().getTime() };
  const tokens = await exchangeCode(deps.config, code, http);
  const externalUserId = await whoopApi(tokens.accessToken, { fetch: deps.fetch, wait: deps.wait }).userId();
  const now = deps.now?.() ?? new Date();
  try {
    return await db.transaction(async (tx) => {
      await lockParticipant(tx, scope.participantId);
      const values = { ...sealed(tokens, deps.tokenKey), externalUserId, scopes: tokens.scope, backfillRequestedAt: now };
      const [updated] = await tx.update(deviceConnections).set(values)
        .where(and(eq(deviceConnections.participantId, scope.participantId), eq(deviceConnections.provider, "whoop"), isNull(deviceConnections.revokedAt)))
        .returning({ id: deviceConnections.id });
      const connection = updated ?? (await tx.insert(deviceConnections).values({ ...values, participantId: scope.participantId, provider: "whoop", connectedAt: now }).returning({ id: deviceConnections.id }))[0]!;
      await recordAuditEvent(tx, {
        actorId: userId, action: updated ? "device_connection.reconnected" : "device_connection.connected", entityType: "device_connection", entityId: connection.id,
        reason: "participant_choice", correlationId: randomUUID(), metadata: { participantId: scope.participantId, provider: "whoop" },
      });
      return "connected" as const;
    });
  } catch (error) {
    if (isLiveExternalUserConflict(error)) return "account_in_use";
    throw error;
  }
}

export type WhoopSyncResult =
  | { status: "ok"; sleeps: number; nights: number }
  | { status: IngestHaltStatus }
  | { status: "no_token" };

/**
 * One sync of one connection over the last `days`: refresh the access token (storing WHOOP's rotated refresh token
 * before anything else), read sleeps and recoveries, and hand them to the shared ingest. Nothing is fetched while the
 * connection, membership or consent does not allow syncing. Throws WhoopAuthError or WhoopApiError on a failed call.
 */
export async function syncWhoopConnection(connectionId: string, days: number, deps: WhoopDeps): Promise<WhoopSyncResult> {
  const status = await syncingStatus(connectionId);
  if (status !== "ok") return { status };
  const [connection] = await db.select({ refreshTokenCiphertext: deviceConnections.refreshTokenCiphertext }).from(deviceConnections)
    .where(eq(deviceConnections.id, connectionId)).limit(1);
  if (!connection?.refreshTokenCiphertext) return { status: "no_token" };

  const now = deps.now?.() ?? new Date();
  const tokens = await refreshTokens(deps.config, decryptToken(connection.refreshTokenCiphertext, deps.tokenKey), { fetch: deps.fetch, now: now.getTime() });
  const [stillLive] = await db.update(deviceConnections).set(sealed(tokens, deps.tokenKey))
    .where(and(eq(deviceConnections.id, connectionId), isNull(deviceConnections.revokedAt))).returning({ id: deviceConnections.id });
  if (!stillLive) {
    // Disconnected while the refresh was in flight: the rotated grant is revoked rather than stored on the closed row.
    await whoopApi(tokens.accessToken, { fetch: deps.fetch, wait: deps.wait }).revokeAccess().catch(() => {});
    return { status: "disconnected" };
  }

  const api = whoopApi(tokens.accessToken, { fetch: deps.fetch, wait: deps.wait });
  const window = { start: new Date(now.getTime() - days * 86_400_000), end: now };
  // Sleeps start a day earlier, so a recovery at the window's start still finds the sleep that dates it.
  const sleeps = await api.sleeps({ start: new Date(window.start.getTime() - 86_400_000), end: now });
  const recoveries = await api.recoveries(window);

  const measured = await ingestSyncedMeasurements(connectionId, mapWhoopSleeps(sleeps));
  if (measured.status !== "ok") return { status: measured.status };
  const nightly = await ingestDailyValues(connectionId, mapWhoopRecoveries(recoveries, sleeps));
  if (nightly.status !== "ok") return { status: nightly.status };
  return { status: "ok", sleeps: measured.results.length, nights: nightly.written };
}

/** An access token this close to expiry is refreshed before a revoke rather than risk it lapsing mid-call. */
const ACCESS_TOKEN_FRESH_MARGIN_MS = 60_000;

/** A WHOOP connection's sealed tokens, as they were before a disconnect or erasure cleared them. */
export type SealedWhoopTokens = { accessTokenCiphertext: string | null; refreshTokenCiphertext: string | null; accessTokenExpiresAt: Date | null };

/**
 * Revokes the grant at WHOOP, best effort: true once WHOOP confirms. Uses the stored access token while it is fresh,
 * otherwise refreshes first. A failure (WHOOP down, the grant already revoked, a poll that rotated the refresh token
 * a moment earlier) answers false; the caller has already stopped syncing and cleared the tokens either way.
 */
export async function revokeWhoopAccess(sealedTokens: SealedWhoopTokens, deps: WhoopDeps): Promise<boolean> {
  try {
    const now = deps.now?.() ?? new Date();
    const { accessTokenCiphertext, refreshTokenCiphertext, accessTokenExpiresAt } = sealedTokens;
    let accessToken = accessTokenCiphertext && accessTokenExpiresAt && accessTokenExpiresAt.getTime() > now.getTime() + ACCESS_TOKEN_FRESH_MARGIN_MS
      ? decryptToken(accessTokenCiphertext, deps.tokenKey) : null;
    if (!accessToken && refreshTokenCiphertext) {
      accessToken = (await refreshTokens(deps.config, decryptToken(refreshTokenCiphertext, deps.tokenKey), { fetch: deps.fetch, now: now.getTime() })).accessToken;
    }
    if (!accessToken) return false;
    await whoopApi(accessToken, { fetch: deps.fetch, wait: deps.wait }).revokeAccess();
    return true;
  } catch {
    return false;
  }
}
