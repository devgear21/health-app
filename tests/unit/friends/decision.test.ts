import { describe, expect, it } from "vitest";

import { friendDecision, friendRelation, type FriendPair } from "@/domain/friends/decision";

const strangers: FriendPair = { friends: false, openRequestFrom: null };
const decide = (action: Parameters<typeof friendDecision>[0]["action"], pair: FriendPair, others: { self?: boolean; sameCompetition?: boolean } = {}) =>
  friendDecision({ action, pair, self: others.self ?? false, sameCompetition: others.sameCompetition ?? true });

describe("friendship decision", () => {
  it("lets a participant send a request to someone in their competition, which then waits open", () => {
    expect(decide("send", strangers)).toEqual({ ok: true, request: "opened", friends: false });
  });

  it("makes the pair friends when the other person already asked: sending accepts their request", () => {
    expect(decide("send", { friends: false, openRequestFrom: "other" })).toEqual({ ok: true, request: "accepted", friends: true });
  });

  it("refuses a request to yourself", () => {
    expect(decide("send", strangers, { self: true })).toEqual({ ok: false, refusal: "self" });
  });

  it("refuses a request to someone in another competition", () => {
    expect(decide("send", strangers, { sameCompetition: false })).toEqual({ ok: false, refusal: "other_competition" });
  });

  it("refuses a request to someone who is already a friend", () => {
    expect(decide("send", { friends: true, openRequestFrom: null })).toEqual({ ok: false, refusal: "already_friends" });
  });

  it("refuses a second request while yours is still open", () => {
    expect(decide("send", { friends: false, openRequestFrom: "actor" })).toEqual({ ok: false, refusal: "request_already_open" });
  });

  it("lets the sender cancel their open request", () => {
    expect(decide("cancel", { friends: false, openRequestFrom: "actor" })).toEqual({ ok: true, request: "cancelled", friends: false });
  });

  it.each([null, "other"] as const)("refuses to cancel when you have no open request (open request from: %s)", (openRequestFrom) => {
    expect(decide("cancel", { friends: false, openRequestFrom })).toEqual({ ok: false, refusal: "no_open_request" });
  });

  it("lets the recipient accept a request, making the pair friends", () => {
    expect(decide("accept", { friends: false, openRequestFrom: "other" })).toEqual({ ok: true, request: "accepted", friends: true });
  });

  it("lets the recipient decline a request, which simply ends it", () => {
    expect(decide("decline", { friends: false, openRequestFrom: "other" })).toEqual({ ok: true, request: "declined", friends: false });
  });

  it.each(["accept", "decline"] as const)("refuses to %s your own request", (action) => {
    expect(decide(action, { friends: false, openRequestFrom: "actor" })).toEqual({ ok: false, refusal: "no_open_request" });
  });

  it.each(["accept", "decline"] as const)("refuses to %s when there is no request", (action) => {
    expect(decide(action, strangers)).toEqual({ ok: false, refusal: "no_open_request" });
  });

  it("lets either friend unfriend the other, ending the friendship", () => {
    expect(decide("unfriend", { friends: true, openRequestFrom: null })).toEqual({ ok: true, request: null, friends: false });
  });

  it("refuses to unfriend someone who is not a friend", () => {
    expect(decide("unfriend", { friends: false, openRequestFrom: "other" })).toEqual({ ok: false, refusal: "not_friends" });
  });

  it.each(["send", "cancel", "accept", "decline", "unfriend"] as const)("refuses to %s with yourself or with someone in another competition", (action) => {
    expect(decide(action, strangers, { self: true })).toEqual({ ok: false, refusal: "self" });
    expect(decide(action, strangers, { sameCompetition: false })).toEqual({ ok: false, refusal: "other_competition" });
  });
});

describe("friend action shown for someone", () => {
  it("offers Add friend to a stranger", () => {
    expect(friendRelation(strangers)).toBe("add");
  });

  it("shows Requested (with Cancel) while your request is open", () => {
    expect(friendRelation({ friends: false, openRequestFrom: "actor" })).toBe("requested");
  });

  it("offers Respond (Accept or Decline) while their request to you is open", () => {
    expect(friendRelation({ friends: false, openRequestFrom: "other" })).toBe("respond");
  });

  it("shows Friends once the pair are friends", () => {
    expect(friendRelation({ friends: true, openRequestFrom: null })).toBe("friends");
  });
});
