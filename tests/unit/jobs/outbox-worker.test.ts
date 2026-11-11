import { describe, expect, it } from "vitest";

import { classifyDeliveryError, retryDelayMs } from "@/server/jobs/outbox-worker";

describe("outbox retry policy", () => {
  it("uses bounded exponential backoff", () => {
    expect(retryDelayMs(1)).toBe(30_000);
    expect(retryDelayMs(2)).toBe(60_000);
    expect(retryDelayMs(8)).toBe(60 * 60 * 1000);
    expect(retryDelayMs(99)).toBe(60 * 60 * 1000);
  });

  it("stores only a bounded error category", () => {
    expect(classifyDeliveryError({ code: "EAUTH", message: "password=secret" })).toBe("smtp_auth");
    expect(classifyDeliveryError({ code: "ECONNREFUSED", message: "sensitive host detail" })).toBe("smtp_connection");
    expect(classifyDeliveryError(new Error("recipient alice@example.com rejected"))).toBe("smtp_delivery");
  });
});
