import "server-only";

import { and, eq, inArray, like } from "drizzle-orm";

import { whatsDue, type Due, type DueSeason } from "@/domain/scheduling/whats-due";
import { db } from "@/server/db";
import { calculationRuns, seasons } from "@/server/db/schema";
import { env } from "@/server/env";
import { queueScheduledCalculation } from "@/server/services/request-calculation";

/** How often the background worker asks what's due. Deduplication keys make extra checks harmless. */
export const DAILY_UPDATE_CHECK_MS = 60_000;

/**
 * The daily trigger: asks "what's due" and carries out the answer. Runs go onto the existing calculation queue (and
 * publish themselves when they complete). A trigger that fires twice does nothing extra, because each due run's key is
 * already recorded.
 */
export async function runDailyUpdateOnce(now = new Date()): Promise<{ due: Due; queued: number; failed: number }> {
  const modes = env.OFFICIAL_ACTIVATION_ENABLED ? (["simulation", "official"] as const) : (["simulation"] as const);
  const activeSeasons = await db.select({ seasonId: seasons.id, groupId: seasons.groupId, baselineEndsOn: seasons.baselineEndsOn, endsOn: seasons.endsOn })
    .from(seasons).where(and(eq(seasons.state, "active"), inArray(seasons.mode, [...modes])));
  if (!activeSeasons.length) return { due: { runs: [] }, queued: 0, failed: 0 };
  const scheduled = await db.select({ seasonId: calculationRuns.seasonId, key: calculationRuns.idempotencyKey }).from(calculationRuns)
    .where(and(inArray(calculationRuns.seasonId, activeSeasons.map((season) => season.seasonId)), like(calculationRuns.idempotencyKey, "scheduled-calculation:%")));
  const dueSeasons: DueSeason[] = activeSeasons.map((season) => ({
    ...season,
    baselineEndsOn: String(season.baselineEndsOn),
    endsOn: String(season.endsOn),
    queuedRunKeys: scheduled.filter((run) => run.seasonId === season.seasonId).map((run) => run.key),
  }));
  const due = whatsDue({ now, seasons: dueSeasons });
  let queued = 0;
  let failed = 0;
  for (const run of due.runs) {
    // One season's problem (for example an unfrozen configuration) must not hold up the others.
    try {
      await queueScheduledCalculation(run, now);
      queued += 1;
    } catch {
      failed += 1;
    }
  }
  return { due, queued, failed };
}
