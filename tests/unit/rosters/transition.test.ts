import { describe, expect, it } from "vitest";

import { rosterTransition, seasonEndedForRoster, selfRosterReplies } from "@/domain/rosters/transition";

describe("roster transition", () => {
  it("lets an admin add someone not on the roster, who then awaits a reply", () => {
    expect(rosterTransition({ current: null, actor: "admin", action: "add", seasonEnded: false })).toEqual({ ok: true, next: "awaiting_reply" });
  });

  it("lets an admin add back someone who left, so they are asked again", () => {
    expect(rosterTransition({ current: "left", actor: "admin", action: "add", seasonEnded: false })).toEqual({ ok: true, next: "awaiting_reply" });
  });

  it.each(["awaiting_reply", "competing", "declined"] as const)("refuses to add someone already on the roster as %s", (current) => {
    expect(rosterTransition({ current, actor: "admin", action: "add", seasonEnded: false })).toEqual({ ok: false, refusal: "already_on_roster" });
  });

  it.each(["awaiting_reply", "competing", "declined", "left"] as const)("lets an admin remove someone who is %s, taking them off the roster", (current) => {
    expect(rosterTransition({ current, actor: "admin", action: "remove", seasonEnded: false })).toEqual({ ok: true, next: null });
  });

  it("refuses to remove someone who is not on the roster", () => {
    expect(rosterTransition({ current: null, actor: "admin", action: "remove", seasonEnded: false })).toEqual({ ok: false, refusal: "not_on_roster" });
  });

  it.each(["awaiting_reply", "declined"] as const)("lets a participant who is %s accept the season and compete", (current) => {
    expect(rosterTransition({ current, actor: "self", action: "accept", seasonEnded: false })).toEqual({ ok: true, next: "competing" });
  });

  it("lets a participant awaiting a reply decline", () => {
    expect(rosterTransition({ current: "awaiting_reply", actor: "self", action: "decline", seasonEnded: false })).toEqual({ ok: true, next: "declined" });
  });

  it("lets a competing participant leave", () => {
    expect(rosterTransition({ current: "competing", actor: "self", action: "leave", seasonEnded: false })).toEqual({ ok: true, next: "left" });
  });

  it("refuses to let a participant who left accept again on their own", () => {
    expect(rosterTransition({ current: "left", actor: "self", action: "accept", seasonEnded: false })).toEqual({ ok: false, refusal: "not_allowed_from_state" });
  });

  it.each([
    ["accept", "competing"], ["decline", "competing"], ["decline", "declined"], ["decline", "left"],
    ["leave", "awaiting_reply"], ["leave", "declined"], ["leave", "left"],
  ] as const)("refuses to %s when %s", (action, current) => {
    expect(rosterTransition({ current, actor: "self", action, seasonEnded: false })).toEqual({ ok: false, refusal: "not_allowed_from_state" });
  });

  it.each(["accept", "decline", "leave"] as const)("refuses to %s for someone not on the roster", (action) => {
    expect(rosterTransition({ current: null, actor: "self", action, seasonEnded: false })).toEqual({ ok: false, refusal: "not_on_roster" });
  });

  it.each([["add", null], ["remove", "competing"]] as const)("refuses to let a participant %s themselves", (action, current) => {
    expect(rosterTransition({ current, actor: "self", action, seasonEnded: false })).toEqual({ ok: false, refusal: "admin_only" });
  });

  it.each([["accept", "awaiting_reply"], ["decline", "awaiting_reply"], ["leave", "competing"]] as const)("refuses to let an admin %s on a participant's behalf", (action, current) => {
    expect(rosterTransition({ current, actor: "admin", action, seasonEnded: false })).toEqual({ ok: false, refusal: "participant_only" });
  });

  it.each([
    ["admin", "add", null], ["admin", "add", "left"], ["admin", "remove", "competing"],
    ["self", "accept", "awaiting_reply"], ["self", "accept", "declined"], ["self", "decline", "awaiting_reply"], ["self", "leave", "competing"],
  ] as const)("refuses everything once the season has ended (%s %s from %s)", (actor, action, current) => {
    expect(rosterTransition({ current, actor, action, seasonEnded: true })).toEqual({ ok: false, refusal: "season_ended" });
  });
});

describe("a participant's own roster replies", () => {
  it.each([
    [null, []], ["awaiting_reply", ["accept", "decline"]], ["declined", ["accept"]], ["competing", ["leave"]], ["left", []],
  ] as const)("from %s offers %j", (current, expected) => {
    expect(selfRosterReplies(current, false)).toEqual(expected);
  });

  it("offers nothing once the season has ended", () => {
    expect(selfRosterReplies("awaiting_reply", true)).toEqual([]);
  });
});

describe("when a season has ended for roster changes", () => {
  it.each([["draft", false], ["approved", false], ["active", false], ["ended", true], ["archived", true]] as const)("%s → %s", (state, ended) => {
    expect(seasonEndedForRoster(state)).toBe(ended);
  });
});
