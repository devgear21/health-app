import "server-only";

import { setTimeout as delay } from "node:timers/promises";

import type { WhoopRecovery, WhoopSleep } from "@/server/integrations/whoop/map";
import { WHOOP_BASE_URL } from "@/server/integrations/whoop/oauth";

/** Typed WHOOP v2 reads (guide §3.2). Each call uses an access token the caller has just refreshed. */

const PAGE_SIZE = 25;
const MAX_RATE_LIMIT_RETRIES = 3;
const MAX_WAIT_MS = 60_000;
/** A revoke runs while the participant waits (disconnect) or inside an erasure, so it gives up rather than hang. */
const REVOKE_TIMEOUT_MS = 10_000;

export class WhoopApiError extends Error {
  constructor(readonly status: number, path: string) {
    super(`WHOOP ${path} answered HTTP ${status}`);
    this.name = "WhoopApiError";
  }
}

export type WhoopWindow = { start: Date; end: Date };
export type WhoopClientOptions = { fetch?: typeof fetch; wait?: (ms: number) => Promise<unknown> };

/** How long to wait before retry `attempt` (0-based) of a 429: WHOOP's Retry-After when given, otherwise 2 s, 4 s, 8 s. */
function backoffMs(response: Response, attempt: number): number {
  const retryAfter = Number(response.headers.get("retry-after"));
  return Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt, MAX_WAIT_MS);
}

export function whoopApi(accessToken: string, options: WhoopClientOptions = {}) {
  const fetchImpl = options.fetch ?? fetch;
  const wait = options.wait ?? delay;

  async function get<T>(path: string, query: Record<string, string> = {}): Promise<T> {
    const url = new URL(`${WHOOP_BASE_URL}/developer${path}`);
    url.search = new URLSearchParams(query).toString();
    for (let attempt = 0; ; attempt += 1) {
      const response = await fetchImpl(url, { headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" } });
      if (response.ok) return await response.json() as T;
      if (response.status !== 429 || attempt >= MAX_RATE_LIMIT_RETRIES) throw new WhoopApiError(response.status, path);
      await wait(backoffMs(response, attempt));
    }
  }

  async function collection<T>(path: string, window: WhoopWindow): Promise<T[]> {
    const records: T[] = [];
    let nextToken: string | null | undefined;
    do {
      const page = await get<{ records?: T[]; next_token?: string | null }>(path, {
        start: window.start.toISOString(), end: window.end.toISOString(), limit: String(PAGE_SIZE), ...(nextToken ? { nextToken } : {}),
      });
      records.push(...(page.records ?? []));
      nextToken = page.next_token;
    } while (nextToken);
    return records;
  }

  return {
    sleeps: (window: WhoopWindow) => collection<WhoopSleep>("/v2/activity/sleep", window),
    recoveries: (window: WhoopWindow) => collection<WhoopRecovery>("/v2/recovery", window),
    /** WHOOP's id for the member, stored as the connection's external user id. */
    userId: async () => String((await get<{ user_id: number }>("/v2/user/profile/basic")).user_id),
    /** Ends this app's access to the member's WHOOP data, so every token issued under the grant stops working. */
    revokeAccess: async () => {
      const path = "/v2/user/access";
      const response = await fetchImpl(new URL(`${WHOOP_BASE_URL}/developer${path}`), {
        method: "DELETE", headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS),
      });
      if (!response.ok) throw new WhoopApiError(response.status, path);
    },
  };
}

export type WhoopApi = ReturnType<typeof whoopApi>;
