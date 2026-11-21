import { describe, expect, it } from "vitest";

import { expiryWarningNotification } from "@/server/notifications/expiry-warning";

describe("privacy-safe expiry warning email", () => {
  const message = expiryWarningNotification();

  it("says a reading will stop counting soon and asks the participant to sign in", () => {
    expect(message.subject).toMatch(/stop counting/i);
    expect(message.textBody).toMatch(/stop counting/i);
    expect(message.textBody).toContain("Sign in");
  });

  it("names no marker and contains no score or value", () => {
    const text = `${message.subject} ${message.textBody}`;
    expect(text).not.toMatch(/score|rank|VO₂|vo2|waist|HbA1c|heart|body fat|sleep|\d/i);
  });
});
