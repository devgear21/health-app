import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** WHOOP OAuth 2 (guide §3.2). Tokens are returned to the caller, which seals them before they reach the database. */

export const WHOOP_BASE_URL = "https://api.prod.whoop.com";
const AUTHORIZE_URL = `${WHOOP_BASE_URL}/oauth/oauth2/auth`;
const TOKEN_URL = `${WHOOP_BASE_URL}/oauth/oauth2/token`;
/** Without `offline` WHOOP sends no refresh token. Kept in step with scripts/setup-whoop.sh. */
export const WHOOP_SCOPES = "read:recovery read:sleep read:profile read:body_measurement offline";
const STATE_TTL_MS = 10 * 60_000;

export type WhoopOAuthConfig = { clientId: string; clientSecret: string; redirectUri: string };
export type WhoopTokens = { accessToken: string; refreshToken: string; expiresAt: Date; scope: string };
export type WhoopHttp = { fetch?: typeof fetch; now?: number };

/** `revoked`: WHOOP no longer accepts the grant, so the participant must reconnect. `failed`: anything else. */
export class WhoopAuthError extends Error {
  constructor(readonly reason: "revoked" | "failed", readonly status?: number) {
    super(`WHOOP authorisation ${reason}${status ? ` (HTTP ${status})` : ""}`);
    this.name = "WhoopAuthError";
  }
}

const sign = (body: string, secret: string) => createHmac("sha256", secret).update(`whoop-oauth-state:${body}`).digest("base64url");

/** A connect attempt's `state`: bound to the signed-in user, unguessable, and valid for ten minutes. */
export function signState(userId: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: userId, n: randomBytes(16).toString("base64url"), e: now + STATE_TTL_MS })).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** True only for an unexpired state this server signed for this user. */
export function verifyState(state: string, userId: string, secret: string, now = Date.now()): boolean {
  const [body, signature, extra] = state.split(".");
  if (!body || !signature || extra !== undefined) return false;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  try {
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { u?: unknown; e?: unknown };
    return claims.u === userId && typeof claims.e === "number" && now <= claims.e;
  } catch {
    return false;
  }
}

export function authorizeUrl(config: WhoopOAuthConfig, state: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({ response_type: "code", client_id: config.clientId, redirect_uri: config.redirectUri, scope: WHOOP_SCOPES, state }).toString();
  return url.toString();
}

/** A token call runs inside a disconnect, an erasure or a poll; a hung WHOOP must not hold any of them. */
const TOKEN_TIMEOUT_MS = 15_000;

async function tokenRequest(config: WhoopOAuthConfig, grant: Record<string, string>, http: WhoopHttp): Promise<WhoopTokens> {
  const now = http.now ?? Date.now();
  const response = await (http.fetch ?? fetch)(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ ...grant, client_id: config.clientId, client_secret: config.clientSecret }).toString(),
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new WhoopAuthError(body.error === "invalid_grant" ? "revoked" : "failed", response.status);
  const { access_token: accessToken, refresh_token: refreshToken, expires_in: expiresIn, scope } = body;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string" || typeof expiresIn !== "number") throw new WhoopAuthError("failed", response.status);
  return { accessToken, refreshToken, expiresAt: new Date(now + expiresIn * 1000), scope: typeof scope === "string" ? scope : "" };
}

export function exchangeCode(config: WhoopOAuthConfig, code: string, http: WhoopHttp = {}): Promise<WhoopTokens> {
  return tokenRequest(config, { grant_type: "authorization_code", code, redirect_uri: config.redirectUri }, http);
}

/** WHOOP rotates the refresh token on every refresh: the caller must store the new one before using the access token. */
export function refreshTokens(config: WhoopOAuthConfig, refreshToken: string, http: WhoopHttp = {}): Promise<WhoopTokens> {
  return tokenRequest(config, { grant_type: "refresh_token", refresh_token: refreshToken, scope: "offline" }, http);
}
