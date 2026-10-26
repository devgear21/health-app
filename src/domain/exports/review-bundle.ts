import { createHash } from "node:crypto";

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function sha256Canonical(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function sanitizeCalculationTrace(trace: unknown): unknown {
  if (!trace || typeof trace !== "object" || Array.isArray(trace)) return trace;
  const safe = { ...(trace as Record<string, unknown>) };
  delete safe.evidence;
  return safe;
}

export function createReviewManifest(payload: Record<string, unknown>) {
  const sections = Object.fromEntries(Object.entries(payload)
    .filter(([, value]) => Array.isArray(value))
    .map(([key, value]) => [key, (value as unknown[]).length]));
  return {
    algorithm: "sha256" as const,
    canonicalization: "sorted-json-v1" as const,
    contentHash: sha256Canonical(payload),
    sections,
  };
}
