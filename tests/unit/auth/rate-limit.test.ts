import { describe, expect, it } from "vitest";

import { rateLimitKey } from "@/server/security/rate-limit";

describe("persistent rate-limit key", () => {
  it("is stable without retaining the client or invitation secret", () => {
    const key = rateLimitKey("invite-accept", "203.0.113.20", "raw-secret-token");
    expect(key).toMatch(/^invite-accept:[a-f0-9]{64}$/);
    expect(key).not.toContain("203.0.113.20");
    expect(key).not.toContain("raw-secret-token");
    expect(rateLimitKey("invite-accept", "203.0.113.20", "raw-secret-token")).toBe(key);
  });
});
