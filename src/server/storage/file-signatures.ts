import "server-only";

/**
 * Whether a file's bytes match the image type it claims. A JPEG starts with a start-of-image marker and has an
 * end-of-image marker (FF D9); many phone cameras (Samsung, Pixel's Ultra HDR, iPhone portrait shots) append trailer
 * data after it, so the end marker is looked for anywhere after the start rather than only in the last two bytes.
 */
export function looksLikeImage(mediaType: string, bytes: Uint8Array): boolean {
  if (mediaType === "image/jpeg") {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return false;
    for (let index = bytes.length - 2; index >= 3; index -= 1) if (bytes[index] === 0xff && bytes[index + 1] === 0xd9) return true;
    return false;
  }
  if (mediaType === "image/png") return Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return false;
}
