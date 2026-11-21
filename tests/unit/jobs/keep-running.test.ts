import { describe, expect, it } from "vitest";

import { keepRunning } from "@/server/jobs/keep-running";

describe("a worker step that fails", () => {
  it("is logged and does not stop the worker", async () => {
    const logged: unknown[] = [];
    const result = await keepRunning("daily_update", async () => { throw new Error("connection refused to db at postgres://secret"); }, "failed", (entry) => logged.push(entry));
    expect(result).toBe("failed");
    expect(logged).toEqual([{ level: "error", task: "daily_update", error: "Error" }]);
  });

  it("passes a successful result through without logging", async () => {
    const logged: unknown[] = [];
    expect(await keepRunning("calculation", async () => "idle" as const, "failed", (entry) => logged.push(entry))).toBe("idle");
    expect(logged).toEqual([]);
  });
});
