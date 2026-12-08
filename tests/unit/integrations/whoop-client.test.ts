import { describe, expect, it } from "vitest";

import { whoopApi, WhoopApiError } from "@/server/integrations/whoop/client";

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };

function scripted(replies: Reply[]) {
  const urls: URL[] = [];
  const auth: string[] = [];
  const waits: number[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    urls.push(new URL(String(url)));
    auth.push(new Headers(init?.headers).get("authorization") ?? "");
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected request");
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers: reply.headers });
  }) as typeof fetch;
  const wait = async (ms: number) => { waits.push(ms); };
  return { urls, auth, waits, api: whoopApi("access-1", { fetch: fetchImpl, wait }) };
}

const window = { start: new Date("2026-12-05T10:00:00Z"), end: new Date("2026-12-08T10:00:00Z") };

describe("WHOOP API client", () => {
  it("reads every page of a collection inside the window", async () => {
    const { urls, auth, api } = scripted([
      { status: 200, body: { records: [{ id: "a" }, { id: "b" }], next_token: "page-2" } },
      { status: 200, body: { records: [{ id: "c" }], next_token: null } },
    ]);
    expect(await api.sleeps(window)).toEqual([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(urls.map((url) => url.pathname)).toEqual(["/developer/v2/activity/sleep", "/developer/v2/activity/sleep"]);
    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual({ start: "2026-12-05T10:00:00.000Z", end: "2026-12-08T10:00:00.000Z", limit: "25" });
    expect(urls[1]!.searchParams.get("nextToken")).toBe("page-2");
    expect(auth).toEqual(["Bearer access-1", "Bearer access-1"]);
  });

  it("reads recoveries from the recovery collection", async () => {
    const { urls, api } = scripted([{ status: 200, body: { records: [{ sleep_id: "s" }] } }]);
    expect(await api.recoveries(window)).toEqual([{ sleep_id: "s" }]);
    expect(urls[0]!.pathname).toBe("/developer/v2/recovery");
  });

  it("reads the WHOOP user id from the basic profile", async () => {
    const { urls, api } = scripted([{ status: 200, body: { user_id: 10129, email: "x@example.invalid", first_name: "X", last_name: "Y" } }]);
    expect(await api.userId()).toBe("10129");
    expect(urls[0]!.pathname).toBe("/developer/v2/user/profile/basic");
  });

  it("waits out a 429 as WHOOP asks, then carries on", async () => {
    const { waits, api } = scripted([
      { status: 429, headers: { "retry-after": "7" } },
      { status: 429 },
      { status: 200, body: { records: [{ id: "a" }] } },
    ]);
    expect(await api.sleeps(window)).toEqual([{ id: "a" }]);
    expect(waits).toEqual([7_000, 4_000]);
  });

  it("gives up after repeated 429s, and fails on other errors without retrying", async () => {
    const limited = scripted(Array.from({ length: 4 }, () => ({ status: 429 })));
    await expect(limited.api.sleeps(window)).rejects.toMatchObject({ status: 429 });
    expect(limited.waits).toHaveLength(3);

    const unauthorised = scripted([{ status: 401 }]);
    await expect(unauthorised.api.recoveries(window)).rejects.toBeInstanceOf(WhoopApiError);
    expect(unauthorised.waits).toEqual([]);
  });
});
