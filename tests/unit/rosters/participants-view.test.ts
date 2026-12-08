import { describe, expect, it } from "vitest";

import { rosterRows, seasonPicker } from "@/domain/rosters/participants-view";
import type { SeasonState } from "@/domain/rosters/current-season";
import type { RosterState } from "@/domain/rosters/transition";

const person = (participantId: string, alias: string, state: RosterState) => ({ participantId, alias, hasPhoto: false, state, activeMember: true });

describe("season participants rows", () => {
  it("lists competing, then awaiting a reply, then declined, then left, each by alias", () => {
    const rows = rosterRows({
      roster: [
        person("p1", "Zed", "left"),
        person("p2", "Bea", "declined"),
        person("p3", "Cal", "competing"),
        person("p4", "Ann", "awaiting_reply"),
        person("p5", "Abe", "competing"),
        person("p6", "Ada", "left"),
      ],
      viewerId: null,
      seasonEnded: false,
    });
    expect(rows.map((row) => row.alias)).toEqual(["Abe", "Cal", "Ann", "Bea", "Ada", "Zed"]);
  });

  const ownAction = (state: RosterState, seasonEnded = false) =>
    rosterRows({ roster: [person("me", "Me", state), person("p2", "Other", "competing")], viewerId: "me", seasonEnded })
      .map((row) => ({ alias: row.alias, isViewer: row.isViewer, ownAction: row.ownAction }));

  it.each(["awaiting_reply", "declined"] as const)("offers Accept on the viewer's own row while they are %s", (state) => {
    expect(ownAction(state)).toContainEqual({ alias: "Me", isViewer: true, ownAction: "accept" });
  });

  it("offers Leave season on the viewer's own row while they compete", () => {
    expect(ownAction("competing")).toContainEqual({ alias: "Me", isViewer: true, ownAction: "leave" });
  });

  it("offers nothing on the viewer's own row once they have left", () => {
    expect(ownAction("left")).toContainEqual({ alias: "Me", isViewer: true, ownAction: null });
  });

  it.each(["awaiting_reply", "declined", "competing"] as const)("offers nothing to a viewer who is %s once the season has ended", (state) => {
    expect(ownAction(state, true)).toContainEqual({ alias: "Me", isViewer: true, ownAction: null });
  });

  it("never offers a roster action on someone else's row", () => {
    expect(ownAction("competing")).toContainEqual({ alias: "Other", isViewer: false, ownAction: null });
  });

  it("carries each other person's friend action, and none on the viewer's own row", () => {
    const rows = rosterRows({
      roster: [person("me", "Me", "competing"), person("p2", "Bo", "declined"), person("p3", "Al", "left")],
      viewerId: "me",
      seasonEnded: true,
      friendAction: (participantId) => (participantId === "p2" ? "friends" : "add"),
    });
    expect(rows.map((row) => [row.alias, row.friendAction])).toEqual([["Me", null], ["Bo", "friends"], ["Al", "add"]]);
  });

  it("shows someone no longer an active member only under the anonymised alias, with no photo and no friend action", () => {
    const removed = { participantId: "3f2a9c1e-0000-4000-8000-000000000000", alias: "Real Name", hasPhoto: true, state: "left" as const, activeMember: false };
    const [row] = rosterRows({ roster: [removed], viewerId: "me", seasonEnded: true, friendAction: () => "add" });
    expect(row).toMatchObject({ alias: "Deleted participant 3f2a9c1e", hasPhoto: false, friendAction: null });
  });

  it("leaves the friend action empty when none is given", () => {
    const rows = rosterRows({ roster: [person("p2", "Bo", "competing")], viewerId: "me", seasonEnded: false });
    expect(rows[0]?.friendAction).toBeNull();
  });
});

const season = (id: string, state: SeasonState, startsOn: string, mode: "official" | "simulation" = "official") => ({ id, name: `Season ${id}`, state, mode, startsOn });

describe("season picker", () => {
  const seasons = [
    season("spring", "ended", "2026-03-01"),
    season("summer", "active", "2026-06-01"),
    season("winter", "archived", "2025-12-01"),
    season("trial", "ended", "2026-05-01", "simulation"),
    season("next", "draft", "2027-01-01"),
  ];

  it("lists the active season first, then past seasons newest first, labelling simulations", () => {
    expect(seasonPicker(seasons, { isAdmin: false }).map((option) => [option.id, option.simulation])).toEqual([
      ["summer", false], ["trial", true], ["spring", false], ["winter", false],
    ]);
  });

  it("shows draft seasons to admins only", () => {
    expect(seasonPicker(seasons, { isAdmin: true }).map((option) => option.id)).toEqual(["summer", "next", "trial", "spring", "winter"]);
    expect(seasonPicker(seasons, { isAdmin: false }).map((option) => option.id)).not.toContain("next");
  });
});
