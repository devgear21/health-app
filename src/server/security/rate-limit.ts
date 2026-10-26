import { createHash } from "node:crypto";

import { sql } from "drizzle-orm";

export function rateLimitKey(scope: string, ...identifiers: string[]): string {
  const digest = createHash("sha256").update(identifiers.join("\0"), "utf8").digest("hex");
  return `${scope}:${digest}`;
}

export async function consumeRateLimit(options: {
  key: string;
  limit: number;
  windowMs: number;
  now?: Date;
}): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = options.now ?? new Date();
  const expiresAt = new Date(now.getTime() + options.windowMs);
  const { db } = await import("@/server/db");
  const result = await db.execute<{ count: number; expires_at: Date }>(sql`
    insert into rate_limit_buckets (key, count, window_started_at, expires_at)
    values (${options.key}, 1, ${now}, ${expiresAt})
    on conflict (key) do update set
      count = case when rate_limit_buckets.expires_at <= ${now} then 1 else rate_limit_buckets.count + 1 end,
      window_started_at = case when rate_limit_buckets.expires_at <= ${now} then ${now} else rate_limit_buckets.window_started_at end,
      expires_at = case when rate_limit_buckets.expires_at <= ${now} then ${expiresAt} else rate_limit_buckets.expires_at end
    returning count, expires_at
  `);
  const row = result.rows[0];
  if (!row) throw new Error("Rate-limit update returned no row");
  const retryAfterSeconds = Math.max(1, Math.ceil((new Date(row.expires_at).getTime() - now.getTime()) / 1000));
  return { allowed: Number(row.count) <= options.limit, retryAfterSeconds };
}
