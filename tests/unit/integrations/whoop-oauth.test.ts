import { describe, expect, it } from "vitest";

import { authorizeUrl, exchangeCode, refreshTokens, signState, verifyState, WhoopAuthError } from "@/server/integrations/whoop/oauth";

const secret = "state-signing-secret-for-tests-only-0123456789";
const config = { clientId: "client-1", clientSecret: "secret-1", redirectUri: "https://health.example/api/integrations/whoop/callback" };
const now = Date.parse("2026-12-08T10:00:00Z");

type Call = { url: string; init: RequestInit };
function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  };
  return { calls, fetchImpl: fetchImpl as typeof fetch };
}

describe("WHOOP OAuth state", () => {
  it("accepts its own state for the same user within ten minutes", () => {
    const state = signState("user-1", secret, now);
    expect(verifyState(state, "user-1", secret, now + 9 * 60_000)).toBe(true);
  });

  it("rejects a state for another user, an expired state, a tampered state and a different secret", () => {
    const state = signState("user-1", secret, now);
    expect(verifyState(state, "user-2", secret, now)).toBe(false);
    expect(verifyState(state, "user-1", secret, now + 11 * 60_000)).toBe(false);
    expect(verifyState(`${state.slice(0, -2)}xx`, "user-1", secret, now)).toBe(false);
    expect(verifyState(state, "user-1", `${secret}-other`, now)).toBe(false);
    expect(verifyState("garbage", "user-1", secret, now)).toBe(false);
  });

  it("gives every connect attempt a different state", () => {
    expect(signState("user-1", secret, now)).not.toBe(signState("user-1", secret, now));
  });
});

describe("WHOOP authorise and token calls", () => {
  it("asks for the five scopes, offline included, with the configured redirect", () => {
    const url = new URL(authorizeUrl(config, "the-state"));
    expect(url.origin + url.pathname).toBe("https://api.prod.whoop.com/oauth/oauth2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code", client_id: "client-1", redirect_uri: config.redirectUri, state: "the-state",
      scope: "read:recovery read:sleep read:profile read:body_measurement offline",
    });
  });

  it("exchanges a code for tokens and works out when the access token expires", async () => {
    const { calls, fetchImpl } = fakeFetch(200, { access_token: "access-1", refresh_token: "refresh-1", expires_in: 3600, scope: "offline read:sleep", token_type: "bearer" });
    expect(await exchangeCode(config, "code-1", { fetch: fetchImpl, now })).toEqual({
      accessToken: "access-1", refreshToken: "refresh-1", expiresAt: new Date(now + 3_600_000), scope: "offline read:sleep",
    });
    expect(calls[0]!.url).toBe("https://api.prod.whoop.com/oauth/oauth2/token");
    expect(Object.fromEntries(new URLSearchParams(String(calls[0]!.init.body)))).toEqual({
      grant_type: "authorization_code", code: "code-1", redirect_uri: config.redirectUri, client_id: "client-1", client_secret: "secret-1",
    });
  });

  it("refreshes with the offline scope so WHOOP sends a new refresh token", async () => {
    const { calls, fetchImpl } = fakeFetch(200, { access_token: "access-2", refresh_token: "refresh-2", expires_in: 3600, scope: "offline" });
    expect((await refreshTokens(config, "refresh-1", { fetch: fetchImpl, now })).refreshToken).toBe("refresh-2");
    expect(Object.fromEntries(new URLSearchParams(String(calls[0]!.init.body)))).toEqual({
      grant_type: "refresh_token", refresh_token: "refresh-1", client_id: "client-1", client_secret: "secret-1", scope: "offline",
    });
  });

  it("reports a refresh token WHOOP no longer accepts as revoked, and anything else as a failure", async () => {
    await expect(refreshTokens(config, "old", { fetch: fakeFetch(400, { error: "invalid_grant" }).fetchImpl, now })).rejects.toMatchObject({ reason: "revoked" });
    await expect(refreshTokens(config, "old", { fetch: fakeFetch(401, { error: "invalid_client" }).fetchImpl, now })).rejects.toMatchObject({ reason: "failed" });
    await expect(refreshTokens(config, "old", { fetch: fakeFetch(503, {}).fetchImpl, now })).rejects.toBeInstanceOf(WhoopAuthError);
    await expect(refreshTokens(config, "old", { fetch: fakeFetch(503, {}).fetchImpl, now })).rejects.toMatchObject({ reason: "failed" });
  });

  it("refuses a token response without a refresh token", async () => {
    await expect(exchangeCode(config, "code-1", { fetch: fakeFetch(200, { access_token: "a", expires_in: 3600 }).fetchImpl, now })).rejects.toMatchObject({ reason: "failed" });
  });
});
