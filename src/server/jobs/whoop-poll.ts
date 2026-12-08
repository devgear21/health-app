import "server-only";

import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { whoopPollPlan } from "@/domain/integrations/whoop-poll";
import { db } from "@/server/db";
import { deviceConnections } from "@/server/db/schema";
import { syncWhoopConnection, type WhoopDeps } from "@/server/integrations/whoop/connection";

/** How often the worker asks which WHOOP connections are due. The 6-hour cadence itself lives in whoopPollPlan. */
export const WHOOP_POLL_CHECK_MS = 60_000;

/**
 * Polls every due WHOOP connection, one at a time (spec "WHOOP sync"). Each connection is claimed by moving its
 * `lastPollAt` first, so a second worker skips it and WHOOP's single-use refresh token is never spent twice. One
 * connection's failure is counted and the rest carry on; a finished backfill is cleared unless a newer one was asked for.
 */
export async function runWhoopPollOnce(deps: WhoopDeps, now = new Date()): Promise<{ polled: number; failed: number }> {
  const live = await db.select({ id: deviceConnections.id, lastPollAt: deviceConnections.lastPollAt, backfillRequestedAt: deviceConnections.backfillRequestedAt })
    .from(deviceConnections)
    .where(and(eq(deviceConnections.provider, "whoop"), isNull(deviceConnections.revokedAt), isNotNull(deviceConnections.refreshTokenCiphertext)));
  let polled = 0;
  let failed = 0;
  for (const connection of live) {
    const plan = whoopPollPlan(connection, now);
    if (!plan) continue;
    const [claimed] = await db.update(deviceConnections).set({ lastPollAt: now })
      .where(and(eq(deviceConnections.id, connection.id), isNull(deviceConnections.revokedAt), sql`${deviceConnections.lastPollAt} is not distinct from ${connection.lastPollAt}`))
      .returning({ id: deviceConnections.id });
    if (!claimed) continue;
    polled += 1;
    try {
      const result = await syncWhoopConnection(connection.id, plan.days, { ...deps, now: () => now });
      if (result.status === "ok" && connection.backfillRequestedAt && plan.days === 30) {
        await db.update(deviceConnections).set({ backfillRequestedAt: null })
          .where(and(eq(deviceConnections.id, connection.id), eq(deviceConnections.backfillRequestedAt, connection.backfillRequestedAt)));
      }
    } catch {
      // Sync health (ticket 05) records why; here the connection simply waits for its next turn.
      failed += 1;
    }
  }
  return { polled, failed };
}
