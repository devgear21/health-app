/**
 * When the worker polls a WHOOP connection, and how far back (spec "WHOOP sync", "Backfill"). Pure.
 * Every 6 hours it re-reads the last 3 days, so late scores and rescores arrive. A first connect, a Marker Source switch
 * to WHOOP, or consent being granted again asks for a 30-day backfill, retried every 15 minutes until one succeeds.
 */

export const WHOOP_POLL_INTERVAL_MS = 6 * 3_600_000;
export const WHOOP_BACKFILL_RETRY_MS = 15 * 60_000;

export type WhoopPollState = { lastPollAt: Date | null; backfillRequestedAt: Date | null };

export function whoopPollPlan(state: WhoopPollState, now: Date): { days: 3 | 30 } | null {
  const { lastPollAt, backfillRequestedAt } = state;
  if (!lastPollAt) return { days: 30 };
  const sinceLastPoll = now.getTime() - lastPollAt.getTime();
  if (backfillRequestedAt) {
    return backfillRequestedAt > lastPollAt || sinceLastPoll >= WHOOP_BACKFILL_RETRY_MS ? { days: 30 } : null;
  }
  return sinceLastPoll >= WHOOP_POLL_INTERVAL_MS ? { days: 3 } : null;
}
