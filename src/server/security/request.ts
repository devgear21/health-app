import { env } from "@/server/env";

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  return origin === new URL(env.BETTER_AUTH_URL).origin || env.TRUSTED_ORIGINS.includes(origin);
}

export function isJsonRequest(request: Request): boolean {
  return request.headers.get("content-type")?.toLowerCase().startsWith("application/json") ?? false;
}
