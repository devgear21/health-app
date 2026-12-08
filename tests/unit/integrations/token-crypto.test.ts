import { describe, expect, it } from "vitest";

import { decryptToken, encryptToken } from "@/server/integrations/token-crypto";

const key = Buffer.alloc(32, 7).toString("base64");

describe("wearable token encryption", () => {
  it("round-trips a token and never stores it in the clear", () => {
    const sealed = encryptToken("whoop-refresh-token", key);
    expect(sealed).not.toContain("whoop-refresh-token");
    expect(decryptToken(sealed, key)).toBe("whoop-refresh-token");
  });

  it("seals the same token differently each time", () => {
    expect(encryptToken("same", key)).not.toBe(encryptToken("same", key));
  });

  it("refuses a tampered token or the wrong key", () => {
    const sealed = encryptToken("whoop-access-token", key);
    const parts = sealed.split(":");
    const body = Buffer.from(parts[3]!, "base64");
    body[0] = body[0]! ^ 1;
    expect(() => decryptToken([...parts.slice(0, 3), body.toString("base64")].join(":"), key)).toThrow();
    expect(() => decryptToken(sealed, Buffer.alloc(32, 8).toString("base64"))).toThrow();
  });
});
