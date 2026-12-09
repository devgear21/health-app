import { describe, expect, it } from "vitest";

import { looksLikeImage } from "@/server/storage/file-signatures";

const jpeg = (...tail: number[]) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9, ...tail]);
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

describe("image signatures", () => {
  it("accepts a JPEG that ends at its end-of-image marker", () => {
    expect(looksLikeImage("image/jpeg", jpeg())).toBe(true);
  });

  it("accepts a phone JPEG with trailer data after the end-of-image marker", () => {
    expect(looksLikeImage("image/jpeg", jpeg(0x00, 0x00, 0x53, 0x45, 0x46, 0x48))).toBe(true);
  });

  it("rejects a JPEG with no end-of-image marker, or one that doesn't start like a JPEG", () => {
    expect(looksLikeImage("image/jpeg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))).toBe(false);
    expect(looksLikeImage("image/jpeg", new Uint8Array([0x89, 0x50, 0xff, 0xd9]))).toBe(false);
    expect(looksLikeImage("image/jpeg", new Uint8Array([0xff, 0xd8, 0xff]))).toBe(false);
  });

  it("checks PNGs by their eight-byte header", () => {
    expect(looksLikeImage("image/png", png)).toBe(true);
    expect(looksLikeImage("image/png", jpeg())).toBe(false);
  });

  it("rejects bytes claimed as a type it doesn't check", () => {
    expect(looksLikeImage("image/gif", png)).toBe(false);
  });
});
