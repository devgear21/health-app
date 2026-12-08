import { describe, expect, it } from "vitest";

import { friendRequestNotices, awaitingReplyNotices } from "@/domain/notices/reply-notices";

const SEASON = "11111111-1111-4111-8111-111111111111";

function place(overrides: Partial<Parameters<typeof awaitingReplyNotices>[0][number]> = {}): Parameters<typeof awaitingReplyNotices>[0][number] {
  return { seasonId: SEASON, seasonName: "Spring 2027", mode: "official", startsOn: "2027-01-04", endsOn: "2027-03-28", state: "awaiting_reply", seasonEnded: false, ...overrides };
}

describe("awaiting reply notices", () => {
  it("asks a participant awaiting a reply whether to compete, naming the season and its dates", () => {
    const [notice] = awaitingReplyNotices([place()]);
    expect(notice?.text).toBe("You've been added to Spring 2027 (4 Jan to 28 Mar). Do you want to compete?");
    expect(notice?.simulation).toBe(false);
    expect(notice?.kind).toBe("roster_reply");
  });

  it("answers through the participant's own roster reply for that season", () => {
    const [notice] = awaitingReplyNotices([place()]);
    expect(notice?.accept).toEqual({ href: `/api/seasons/${SEASON}/roster`, body: { action: "accept" } });
    expect(notice?.decline).toEqual({ href: `/api/seasons/${SEASON}/roster`, body: { action: "decline" } });
  });

  it("shows the season's current dates, so a date change shows straight away", () => {
    const [notice] = awaitingReplyNotices([place({ startsOn: "2027-02-01", endsOn: "2027-04-30" })]);
    expect(notice?.text).toContain("(1 Feb to 30 Apr)");
  });

  it("labels a simulation season", () => {
    expect(awaitingReplyNotices([place({ mode: "simulation" })])[0]?.simulation).toBe(true);
  });

  it("disappears once the participant has answered or left", () => {
    expect(awaitingReplyNotices([place({ state: "competing" }), place({ state: "declined" }), place({ state: "left" })])).toEqual([]);
  });

  it("disappears when the season has ended", () => {
    expect(awaitingReplyNotices([place({ seasonEnded: true })])).toEqual([]);
  });

  it("gives each place awaiting a reply its own notice", () => {
    const other = "22222222-2222-4222-8222-222222222222";
    const notices = awaitingReplyNotices([place(), place({ seasonId: other, seasonName: "Summer 2027" })]);
    expect(notices.map((notice) => notice.id)).toEqual([`roster_reply:${SEASON}`, `roster_reply:${other}`]);
  });
});

describe("friend request notices", () => {
  const SENDER = "33333333-3333-4333-8333-333333333333";
  const request = { requestId: "44444444-4444-4444-8444-444444444444", participantId: SENDER, alias: "Kestrel" };

  it("tells the participant who asked to be friends", () => {
    const [notice] = friendRequestNotices([request]);
    expect(notice?.text).toBe("Kestrel sent you a friend request.");
    expect(notice?.kind).toBe("friend_request");
    expect(notice?.simulation).toBe(false);
  });

  it("answers through the friend action towards the sender", () => {
    const [notice] = friendRequestNotices([request]);
    expect(notice?.accept).toEqual({ href: `/api/friends/${SENDER}`, body: { action: "accept" } });
    expect(notice?.decline).toEqual({ href: `/api/friends/${SENDER}`, body: { action: "decline" } });
  });

  it("gives each incoming request its own notice, keyed by the request", () => {
    const other = { requestId: "55555555-5555-4555-8555-555555555555", participantId: "66666666-6666-4666-8666-666666666666", alias: "Heron" };
    expect(friendRequestNotices([request, other]).map((notice) => notice.id)).toEqual([`friend_request:${request.requestId}`, `friend_request:${other.requestId}`]);
  });
});
