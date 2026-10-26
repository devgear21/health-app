import { describe, expect, it } from "vitest";

import {
  evaluateInvitation,
  hashInvitationToken,
  normalizeInvitationEmail,
} from "@/domain/auth/invitations";

describe("invitation policy", () => {
  const now = new Date("2026-10-23T12:00:00.000Z");

  it("normalizes the bound recipient email", () => {
    expect(normalizeInvitationEmail("  Alice.Example@Example.COM ")).toBe("alice.example@example.com");
  });

  it("hashes tokens deterministically without retaining the raw token", () => {
    const token = "synthetic-invite-token";
    const hash = hashInvitationToken(token);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashInvitationToken(token)).toBe(hash);
  });

  it.each([
    ["accepted", { acceptedAt: new Date("2026-10-22T12:00:00.000Z") }],
    ["revoked", { revokedAt: new Date("2026-10-22T12:00:00.000Z") }],
    ["expired", { expiresAt: new Date("2026-10-23T11:59:59.000Z") }],
    ["email_mismatch", { candidateEmail: "other@example.com" }],
  ] as const)("rejects an invitation that is %s", (reason, overrides) => {
    expect(evaluateInvitation({
      recipientEmail: "alice@example.com",
      candidateEmail: "alice@example.com",
      expiresAt: new Date("2026-10-24T12:00:00.000Z"),
      acceptedAt: null,
      revokedAt: null,
      now,
      ...overrides,
    })).toEqual({ allowed: false, reason });
  });

  it("accepts an unused, unrevoked, unexpired invite for the bound email", () => {
    expect(evaluateInvitation({
      recipientEmail: "Alice@Example.com",
      candidateEmail: " alice@example.COM ",
      expiresAt: new Date("2026-10-24T12:00:00.000Z"),
      acceptedAt: null,
      revokedAt: null,
      now,
    })).toEqual({ allowed: true });
  });
});
