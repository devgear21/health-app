/**
 * When the worker polls a WHOOP connection, and how far back (spec "WHOOP sync", "Backfill"). Pure.
 * Every 6 hours it re-reads the last 3 days, so late scores and rescores arrive. A first connect or a Marker Source
 * switch to WHOOP asks for a 30-day backfill (`backfillRequestedAt`), retried every 15 minutes until one succeeds.
 */

export const WHOOP_POLL_INTERVAL_MS = 6 * 3_600_000;
export const WHOOP_BACKFILL_RETRY_MS = 15 * 60_000;

export type WhoopPollState = { lastPollAt: Date | null; backfillRequestedAt: Date | null };
export type WhoopPollPlan = { days: 3 | 30; backfill: boolean };

const routine: WhoopPollPlan = { days: 3, backfill: false };
const backfill: WhoopPollPlan = { days: 30, backfill: true };

export function whoopPollPlan(state: WhoopPollState, now: Date): WhoopPollPlan | null {
  const { lastPollAt, backfillRequestedAt } = state;
  if (!lastPollAt) return backfill;
  const sinceLastPoll = now.getTime() - lastPollAt.getTime();
  if (backfillRequestedAt) {
    return backfillRequestedAt > lastPollAt || sinceLastPoll >= WHOOP_BACKFILL_RETRY_MS ? backfill : null;
  }
  return sinceLastPoll >= WHOOP_POLL_INTERVAL_MS ? routine : null;
}
