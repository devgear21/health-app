import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Loads the real public/sw.js into a fake service-worker scope and drives it through its events.
type Listener = (event: unknown) => void;

function loadWorker(network: (request: FakeRequest) => Promise<string>) {
  const listeners: Record<string, Listener> = {};
  const stores = new Map<string, Map<string, string>>();
  const fetched: string[] = [];
  const cache = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      addAll: async (urls: string[]) => { for (const url of urls) store.set(url, `cached:${url}`); },
    };
  };
  const scope = {
    addEventListener: (type: string, listener: Listener) => { listeners[type] = listener; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    caches: {
      open: async (name: string) => cache(name),
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
      match: async (url: string) => { for (const store of stores.values()) if (store.has(url)) return store.get(url); return undefined; },
    },
    fetch: (request: FakeRequest) => { fetched.push(request.url); return network(request); },
  };
  runInNewContext(readFileSync(join(process.cwd(), "public", "sw.js"), "utf8"), { self: scope, caches: scope.caches, fetch: scope.fetch, Response: FakeResponse });

  async function lifecycle(type: "install" | "activate") {
    const waits: Promise<unknown>[] = [];
    listeners[type]!({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  }
  async function request(req: FakeRequest): Promise<{ handled: false } | { handled: true; body: unknown }> {
    let responded: Promise<unknown> | undefined;
    listeners.fetch!({ request: req, respondWith: (p: Promise<unknown>) => { responded = p; } });
    return responded ? { handled: true, body: await responded } : { handled: false };
  }
  return { lifecycle, request, stores, fetched };
}

type FakeRequest = { url: string; mode: string; method: string };
class FakeResponse { constructor(private readonly text: string) {} toString() { return this.text; } }
const page = (path: string): FakeRequest => ({ url: `https://lb.example${path}`, mode: "navigate", method: "GET" });
const offline = async () => { throw new TypeError("Failed to fetch"); };
const online = async (r: FakeRequest) => `network:${r.url}`;

describe("service worker", () => {
  it("shows the offline page when a page can't be loaded", async () => {
    const sw = loadWorker(offline);
    await sw.lifecycle("install");
    expect(await sw.request(page("/dashboard"))).toEqual({ handled: true, body: "cached:/offline.html" });
  });

  it("still answers a failed page load if the offline page has gone from the cache", async () => {
    const sw = loadWorker(offline);
    const body = await sw.request(page("/dashboard"));
    expect(body).toMatchObject({ handled: true });
    expect(String((body as { body: unknown }).body)).toContain("offline");
  });

  it("serves pages from the network and stores nothing but the offline page", async () => {
    const sw = loadWorker(online);
    await sw.lifecycle("install");
    await sw.lifecycle("activate");
    expect(await sw.request(page("/progress"))).toEqual({ handled: true, body: "network:https://lb.example/progress" });
    const stored = [...sw.stores.values()].flatMap((store) => [...store.keys()]);
    expect(stored).toEqual(["/offline.html"]);
  });

  it("leaves API calls, evidence files and other assets entirely to the browser, even offline", async () => {
    const sw = loadWorker(offline);
    await sw.lifecycle("install");
    for (const req of [
      { url: "https://lb.example/api/auth/get-session", mode: "cors", method: "GET" },
      { url: "https://lb.example/evidence-files/abc", mode: "no-cors", method: "GET" },
      { url: "https://lb.example/_next/static/chunks/app.js", mode: "no-cors", method: "GET" },
    ]) expect(await sw.request(req)).toEqual({ handled: false });
    expect(sw.fetched).toEqual([]);
  });

  it("clears caches left by older versions when a new version takes over", async () => {
    const sw = loadWorker(online);
    sw.stores.set("offline-v0", new Map([["/old", "stale"]]));
    await sw.lifecycle("install");
    await sw.lifecycle("activate");
    expect([...sw.stores.keys()]).toEqual(["offline-v1"]);
  });
});
