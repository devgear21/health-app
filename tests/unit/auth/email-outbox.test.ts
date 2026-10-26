import { describe, expect, it } from "vitest";

import { buildAuthEmail } from "@/server/notifications/auth-email";

describe("authentication email outbox", () => {
  it("builds a generic verification message without putting the token in its deduplication key", () => {
    const url = "https://health.example.test/api/auth/verify-email?token=secret-token";
    const message = buildAuthEmail("verification", " Alice@Example.COM ", url);

    expect(message.recipientEmail).toBe("alice@example.com");
    expect(message.subject).toBe("Verify your Health Leaderboard email");
    expect(message.textBody).toContain(url);
    expect(message.deduplicationKey).toMatch(/^auth-email:verification:[a-f0-9]{64}$/);
    expect(message.deduplicationKey).not.toContain("secret-token");
  });

  it("uses a non-health-specific password reset subject", () => {
    const message = buildAuthEmail("password_reset", "alice@example.com", "https://example.test/reset");
    expect(message.subject).toBe("Reset your Health Leaderboard password");
  });

  it("builds an invitation message without exposing health values", () => {
    const message = buildAuthEmail("invitation", "alice@example.com", "https://example.test/invite?token=secret");
    expect(message.subject).toBe("You're invited to Health Leaderboard");
    expect(message.textBody).toContain("https://example.test/invite?token=secret");
    expect(message.deduplicationKey).toMatch(/^auth-email:invitation:[a-f0-9]{64}$/);
  });
});
