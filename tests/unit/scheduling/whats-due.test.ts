import { describe, expect, it } from "vitest";

import { whatsDue, type DueExpiry, type DueSeason } from "@/domain/scheduling/whats-due";

const season: DueSeason = {
  seasonId: "season-1",
  groupId: "group-1",
  baselineEndsOn: "2026-07-14",
  endsOn: "2026-09-30",
  queuedRunKeys: [],
};

describe("what's due: daily calculation runs", () => {
  it("queues one run for an active season at 02:00 UK time (01:00 UTC in summer)", () => {
    const due = whatsDue({ now: new Date("2026-08-10T01:00:00Z"), seasons: [season] });
    expect(due.runs).toEqual([{
      kind: "daily", seasonId: "season-1", groupId: "group-1", dueOn: "2026-08-10",
      cutoffAt: new Date("2026-08-10T01:00:00Z"), key: "scheduled-calculation:season-1:daily:2026-08-10",
    }]);
  });

  it("does not queue today's run before 02:00 UK time", () => {
    const yesterdayDone = { ...season, queuedRunKeys: ["scheduled-calculation:season-1:daily:2026-08-09"] };
    expect(whatsDue({ now: new Date("2026-08-10T00:59:59Z"), seasons: [yesterdayDone] }).runs).toEqual([]);
  });

  it("uses 02:00 UK time in winter, which is 02:00 UTC", () => {
    const winter: DueSeason = { ...season, baselineEndsOn: "2026-11-14", endsOn: "2027-02-28" };
    expect(whatsDue({ now: new Date("2026-12-01T01:30:00Z"), seasons: [winter] }).runs.map((run) => run.dueOn)).toEqual(["2026-11-30"]);
    expect(whatsDue({ now: new Date("2026-12-01T02:00:00Z"), seasons: [winter] }).runs.map((run) => run.cutoffAt))
      .toEqual([new Date("2026-12-01T02:00:00Z")]);
  });

  it("still queues today's run later in the day if the trigger missed 02:00", () => {
    const due = whatsDue({ now: new Date("2026-08-10T16:45:00Z"), seasons: [season] });
    expect(due.runs.map((run) => [run.dueOn, run.cutoffAt])).toEqual([["2026-08-10", new Date("2026-08-10T01:00:00Z")]]);
  });

  it("uses the UK date, not the UTC date, just after midnight UK time", () => {
    // 23:30 UTC on 9 August is 00:30 on 10 August in London: today's 02:00 run is not due yet, and yesterday's is.
    const due = whatsDue({ now: new Date("2026-08-09T23:30:00Z"), seasons: [season] });
    expect(due.runs.map((run) => run.dueOn)).toEqual(["2026-08-09"]);
  });

  it("does not re-queue a run that is already queued or done", () => {
    const queued = { ...season, queuedRunKeys: ["scheduled-calculation:season-1:daily:2026-08-10"] };
    expect(whatsDue({ now: new Date("2026-08-10T03:00:00Z"), seasons: [queued] }).runs).toEqual([]);
  });

  it("queues one run per active season", () => {
    const other: DueSeason = { ...season, seasonId: "season-2", groupId: "group-2" };
    expect(whatsDue({ now: new Date("2026-08-10T03:00:00Z"), seasons: [season, other] }).runs.map((run) => run.seasonId))
      .toEqual(["season-1", "season-2"]);
  });
});

describe("what's due: the baseline window", () => {
  it("queues nothing while the baseline window is open, including on its last day", () => {
    expect(whatsDue({ now: new Date("2026-07-01T03:00:00Z"), seasons: [season] }).runs).toEqual([]);
    expect(whatsDue({ now: new Date("2026-07-14T03:00:00Z"), seasons: [season] }).runs).toEqual([]);
  });

  it("queues the first run the day after the baseline window closes", () => {
    expect(whatsDue({ now: new Date("2026-07-15T01:00:00Z"), seasons: [season] }).runs.map((run) => run.dueOn)).toEqual(["2026-07-15"]);
  });
});

describe("what's due: the season's last day", () => {
  it("queues a daily run on the last day", () => {
    expect(whatsDue({ now: new Date("2026-09-30T03:00:00Z"), seasons: [season] }).runs.map((run) => [run.kind, run.dueOn]))
      .toEqual([["daily", "2026-09-30"]]);
  });

  it("queues a final run covering the whole last day at 02:00 UK time the morning after", () => {
    expect(whatsDue({ now: new Date("2026-10-01T00:30:00Z"), seasons: [season] }).runs.map((run) => [run.kind, run.dueOn])).toEqual([["daily", "2026-09-30"]]);
    expect(whatsDue({ now: new Date("2026-10-01T01:00:00Z"), seasons: [season] }).runs).toEqual([{
      kind: "final", seasonId: "season-1", groupId: "group-1", dueOn: "2026-09-30",
      cutoffAt: new Date("2026-10-01T01:00:00Z"), key: "scheduled-calculation:season-1:final:2026-09-30",
    }]);
  });

  it("still queues the final run days later if it was missed, and no daily runs after the last day", () => {
    expect(whatsDue({ now: new Date("2026-10-04T09:00:00Z"), seasons: [season] }).runs.map((run) => [run.kind, run.dueOn]))
      .toEqual([["final", "2026-09-30"]]);
  });

  it("queues nothing more once the final run is queued", () => {
    const done = { ...season, queuedRunKeys: ["scheduled-calculation:season-1:final:2026-09-30"] };
    expect(whatsDue({ now: new Date("2026-10-04T09:00:00Z"), seasons: [done] }).runs).toEqual([]);
  });
});

describe("what's due: a season an admin has ended", () => {
  it("still queues the final run when the season was ended on its last day, before the run was due", () => {
    const ended: DueSeason = { ...season, endedOn: "2026-09-30" };
    expect(whatsDue({ now: new Date("2026-10-01T01:00:00Z"), seasons: [ended] }).runs.map((run) => [run.kind, run.dueOn]))
      .toEqual([["final", "2026-09-30"]]);
  });

  it("still queues the final run when the season was ended after its last day", () => {
    const ended: DueSeason = { ...season, endedOn: "2026-10-02" };
    expect(whatsDue({ now: new Date("2026-10-03T09:00:00Z"), seasons: [ended] }).runs.map((run) => run.kind)).toEqual(["final"]);
  });

  it("queues no daily runs for an ended season while waiting for the final run", () => {
    const ended: DueSeason = { ...season, endedOn: "2026-09-30" };
    expect(whatsDue({ now: new Date("2026-09-30T18:00:00Z"), seasons: [ended] }).runs).toEqual([]);
  });

  it("queues nothing for a season ended before its last day", () => {
    const ended: DueSeason = { ...season, endedOn: "2026-09-20" };
    expect(whatsDue({ now: new Date("2026-09-21T09:00:00Z"), seasons: [ended] }).runs).toEqual([]);
    expect(whatsDue({ now: new Date("2026-10-01T09:00:00Z"), seasons: [ended] }).runs).toEqual([]);
  });

  it("does not queue a final run for a season that ended long ago", () => {
    const ended: DueSeason = { ...season, endedOn: "2026-09-30" };
    expect(whatsDue({ now: new Date("2026-11-30T09:00:00Z"), seasons: [ended] }).runs).toEqual([]);
  });
});

describe("what's due: expiry notices", () => {
  const counting: DueExpiry = { participantId: "p-1", seasonId: "season-1", marker: "hba1c", expiresOn: "2026-08-17", expired: false };

  it("warns seven days before a marker's evidence stops counting", () => {
    expect(whatsDue({ now: new Date("2026-08-10T03:00:00Z"), seasons: [], expiries: [counting], noticeKeys: [] }).notices).toEqual([{
      kind: "warning", participantId: "p-1", seasonId: "season-1", marker: "hba1c", expiresOn: "2026-08-17",
      key: "expiry-notice:p-1:hba1c:2026-08-17:warning",
    }]);
  });

  it("tells the participant on the day the calculation reports the marker expired", () => {
    const expired: DueExpiry = { ...counting, expired: true };
    expect(whatsDue({ now: new Date("2026-08-17T03:00:00Z"), seasons: [], expiries: [expired], noticeKeys: [] }).notices).toEqual([{
      kind: "expired", participantId: "p-1", seasonId: "season-1", marker: "hba1c", expiresOn: "2026-08-17",
      key: "expiry-notice:p-1:hba1c:2026-08-17:expired",
    }]);
  });

  it("creates each notice once", () => {
    const now = new Date("2026-08-12T03:00:00Z");
    expect(whatsDue({ now, seasons: [], expiries: [counting], noticeKeys: ["expiry-notice:p-1:hba1c:2026-08-17:warning"] }).notices).toEqual([]);
    const expired: DueExpiry = { ...counting, expired: true };
    expect(whatsDue({ now: new Date("2026-08-18T03:00:00Z"), seasons: [], expiries: [expired], noticeKeys: ["expiry-notice:p-1:hba1c:2026-08-17:expired"] }).notices).toEqual([]);
  });

  it("does not warn more than seven days ahead, uses the UK date, and does not warn about evidence that has already expired", () => {
    // 22:30 UTC on 9 August is 23:30 on 9 August in London (eight days ahead); 23:30 UTC is already 10 August there.
    expect(whatsDue({ now: new Date("2026-08-09T22:30:00Z"), seasons: [], expiries: [counting], noticeKeys: [] }).notices).toEqual([]);
    expect(whatsDue({ now: new Date("2026-08-09T23:30:00Z"), seasons: [], expiries: [counting], noticeKeys: [] }).notices.map((notice) => notice.kind)).toEqual(["warning"]);
    expect(whatsDue({ now: new Date("2026-08-17T03:00:00Z"), seasons: [], expiries: [counting], noticeKeys: [] }).notices).toEqual([]);
  });

  it("gives a new warning when new evidence moves the expiry date", () => {
    const warned = ["expiry-notice:p-1:hba1c:2026-08-17:warning"];
    const renewed: DueExpiry = { ...counting, expiresOn: "2026-11-10" };
    expect(whatsDue({ now: new Date("2026-11-04T03:00:00Z"), seasons: [], expiries: [renewed], noticeKeys: warned }).notices.map((notice) => notice.key))
      .toEqual(["expiry-notice:p-1:hba1c:2026-11-10:warning"]);
  });

  it("still creates a missed expired notice within seven days, but not for long-expired evidence", () => {
    const expired: DueExpiry = { ...counting, expired: true };
    expect(whatsDue({ now: new Date("2026-08-23T03:00:00Z"), seasons: [], expiries: [expired], noticeKeys: [] }).notices.map((notice) => notice.kind)).toEqual(["expired"]);
    expect(whatsDue({ now: new Date("2026-08-24T03:00:00Z"), seasons: [], expiries: [expired], noticeKeys: [] }).notices).toEqual([]);
  });
});
