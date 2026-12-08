/** The Season Participants view: everyone on a season's roster, in roster-state order, with the viewer's own reply. */

import { selfRosterReplies, type RosterState } from "./transition";

export type RosterEntry = { participantId: string; alias: string; hasPhoto: boolean; state: RosterState };

/** The roster reply the viewer's own row offers: Accept (Awaiting Reply or Declined) or Leave season (Competing). */
export type OwnRosterAction = "accept" | "leave";

export type SeasonParticipantsRow<Friend = never> = RosterEntry & {
  isViewer: boolean;
  /** Only ever set on the viewer's own row, and never once the season has ended. */
  ownAction: OwnRosterAction | null;
  /** Someone else's friend action (Add friend, Requested, Respond, Friends); null on the viewer's own row or when none is given. */
  friendAction: Friend | null;
};

const stateOrder: Record<RosterState, number> = { competing: 0, awaiting_reply: 1, declined: 2, left: 3 };

function ownActionFor(state: RosterState, seasonEnded: boolean): OwnRosterAction | null {
  const replies = selfRosterReplies(state, seasonEnded);
  if (replies.includes("accept")) return "accept";
  if (replies.includes("leave")) return "leave";
  return null;
}

/**
 * Rows sorted Competing, Awaiting Reply, Declined, Left, then by alias. `friendAction` gives each other person's
 * friend action; friendships outlast seasons, so it applies whatever the season's state.
 */
export function seasonParticipantsRows<Friend = never>(input: {
  roster: RosterEntry[];
  viewerId: string | null;
  seasonEnded: boolean;
  friendAction?: (participantId: string) => Friend;
}): SeasonParticipantsRow<Friend>[] {
  return [...input.roster]
    .sort((a, b) => stateOrder[a.state] - stateOrder[b.state] || a.alias.localeCompare(b.alias))
    .map((entry) => {
      const isViewer = entry.participantId === input.viewerId;
      return {
        ...entry,
        isViewer,
        ownAction: isViewer ? ownActionFor(entry.state, input.seasonEnded) : null,
        friendAction: !isViewer && input.friendAction ? input.friendAction(entry.participantId) : null,
      };
    });
}

type SeasonState = "draft" | "approved" | "active" | "ended" | "archived";
export type PickerSeason = { id: string; name: string; state: SeasonState; mode: "official" | "simulation"; startsOn: string };
export type SeasonOption = { id: string; name: string; simulation: boolean };

/** The competition's seasons for the picker: active first, then the rest newest first. Draft seasons are for admins only. */
export function seasonPicker(seasons: PickerSeason[], viewer: { isAdmin: boolean }): SeasonOption[] {
  return seasons
    .filter((season) => season.state !== "draft" || viewer.isAdmin)
    .sort((a, b) => Number(b.state === "active") - Number(a.state === "active") || b.startsOn.localeCompare(a.startsOn))
    .map((season) => ({ id: season.id, name: season.name, simulation: season.mode === "simulation" }));
}
