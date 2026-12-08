import { describe, expect, it } from "vitest";

import { whoopPollPlan } from "@/domain/integrations/whoop-poll";

const now = new Date("2026-12-08T12:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

describe("WHOOP poll plan", () => {
  it("pulls 30 days from a connection never polled", () => {
    expect(whoopPollPlan({ lastPollAt: null, backfillRequestedAt: null }, now)).toEqual({ days: 30, backfill: true });
  });

  it("polls the last 3 days once 6 hours have passed, and not before", () => {
    expect(whoopPollPlan({ lastPollAt: hoursAgo(6), backfillRequestedAt: null }, now)).toEqual({ days: 3, backfill: false });
    expect(whoopPollPlan({ lastPollAt: hoursAgo(5.9), backfillRequestedAt: null }, now)).toBeNull();
  });

  it("pulls 30 days straight away when a backfill was asked for after the last poll", () => {
    expect(whoopPollPlan({ lastPollAt: hoursAgo(1), backfillRequestedAt: hoursAgo(0.5) }, now)).toEqual({ days: 30, backfill: true });
  });

  it("retries a backfill that is still outstanding after a failed poll every 15 minutes", () => {
    expect(whoopPollPlan({ lastPollAt: hoursAgo(0.2), backfillRequestedAt: hoursAgo(1) }, now)).toBeNull();
    expect(whoopPollPlan({ lastPollAt: hoursAgo(0.25), backfillRequestedAt: hoursAgo(1) }, now)).toEqual({ days: 30, backfill: true });
  });
});
