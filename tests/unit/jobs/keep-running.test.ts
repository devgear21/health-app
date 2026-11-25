import { describe, expect, it } from "vitest";

import { keepRunning } from "@/server/jobs/keep-running";

const failWith = (error: unknown) => async () => { throw error; };

describe("a worker step that fails", () => {
  it("is logged with the error's name, message and code and does not stop the worker", async () => {
    const logged: unknown[] = [];
    const error = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    const result = await keepRunning("daily_update", failWith(error), "failed", (entry) => logged.push(entry));
    expect(result).toBe("failed");
    expect(logged).toEqual([{ level: "error", task: "daily_update", error: { name: "Error", message: "connect ECONNREFUSED", code: "ECONNREFUSED" } }]);
  });

  it("leaves out the code when the error has none", async () => {
    const logged: unknown[] = [];
    await keepRunning("outbox", failWith(new TypeError("fetch failed")), "failed", (entry) => logged.push(entry));
    expect(logged).toEqual([{ level: "error", task: "outbox", error: { name: "TypeError", message: "fetch failed" } }]);
  });

  it("keeps addresses, connection secrets and reading values out of the message", async () => {
    const logged: Array<{ error: { message?: string } }> = [];
    await keepRunning("outbox", failWith(new Error("send to ana@example.com failed via postgres://app:hunter2@db:5432/health, value 94.5")), "failed", (entry) => logged.push(entry));
    expect(logged[0]?.error.message).toBe("send to [email] failed via postgres://[redacted]@db:#/health, value #");
  });

  it("logs something that is not an Error as unknown", async () => {
    const logged: unknown[] = [];
    await keepRunning("calculation", failWith("boom"), "failed", (entry) => logged.push(entry));
    expect(logged).toEqual([{ level: "error", task: "calculation", error: { name: "unknown" } }]);
  });

  it("passes a successful result through without logging", async () => {
    const logged: unknown[] = [];
    expect(await keepRunning("calculation", async () => "idle" as const, "failed", (entry) => logged.push(entry))).toBe("idle");
    expect(logged).toEqual([]);
  });
});
