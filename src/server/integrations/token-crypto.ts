import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Wearable OAuth tokens are sealed with AES-256-GCM before they reach the database.
// Format: v1:<iv>:<auth tag>:<ciphertext>, each part base64.
const version = "v1";

function keyBytes(base64Key: string): Buffer {
  const key = Buffer.from(base64Key, "base64");
  if (key.length !== 32) throw new RangeError("WEARABLE_TOKEN_KEY must be 32 bytes");
  return key;
}

export function encryptToken(plain: string, base64Key: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes(base64Key), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [version, iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(":");
}

export function decryptToken(sealed: string, base64Key: string): string {
  const [tag, iv, authTag, body] = sealed.split(":");
  if (tag !== version || !iv || !authTag || body === undefined) throw new Error("Unrecognised sealed token");
  const decipher = createDecipheriv("aes-256-gcm", keyBytes(base64Key), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(authTag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
}
