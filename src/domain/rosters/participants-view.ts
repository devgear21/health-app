/** The Season Participants view: everyone on a season's roster, in roster-state order, with the viewer's own reply. */

import type { FriendRelation } from "@/domain/friends/decision";
import { deletedParticipantAlias } from "@/domain/profiles/deleted-participant";
import type { SeasonState } from "@/domain/rosters/current-season";

import { selfRosterReplies, type RosterState } from "./transition";

/** `activeMember` is false once the person was removed from the competition or had their data deleted. */
export type RosterEntry = { participantId: string; alias: string; hasPhoto: boolean; state: RosterState; activeMember: boolean };

/** The roster reply the viewer's own row offers: Accept (Awaiting Reply or Declined) or Leave season (Competing). */
export type OwnRosterAction = "accept" | "leave";

export type RosterRow = RosterEntry & {
  isViewer: boolean;
  /** Only ever set on the viewer's own row, and never once the season has ended. */
  ownAction: OwnRosterAction | null;
  /** Someone else's friend action (Add friend, Requested, Respond, Friends); null on the viewer's own row, for former members, or when none is given. */
  friendAction: FriendRelation | null;
};

const stateOrder: Record<RosterState, number> = { competing: 0, awaiting_reply: 1, declined: 2, left: 3 };

function ownActionFor(state: RosterState, seasonEnded: boolean): OwnRosterAction | null {
  const replies = selfRosterReplies(state, seasonEnded);
  if (replies.includes("accept")) return "accept";
  if (replies.includes("leave")) return "leave";
  return null;
}

/** Someone who is no longer a member keeps their place in the season's history, but only under the anonymised alias. */
function anonymisedIfFormer(entry: RosterEntry): RosterEntry {
  return entry.activeMember ? entry : { ...entry, alias: deletedParticipantAlias(entry.participantId), hasPhoto: false };
}

/**
 * The Season Participants view's rows, sorted Competing, Awaiting Reply, Declined, Left, then by alias. `friendAction`
 * gives each other active member's friend action; friendships outlast seasons, so it applies whatever the season's state.
 */
export function rosterRows(input: {
  roster: RosterEntry[];
  viewerId: string | null;
  seasonEnded: boolean;
  friendAction?: (participantId: string) => FriendRelation | null;
}): RosterRow[] {
  return input.roster.map(anonymisedIfFormer)
    .sort((a, b) => stateOrder[a.state] - stateOrder[b.state] || a.alias.localeCompare(b.alias))
    .map((entry) => {
      const isViewer = entry.participantId === input.viewerId;
      return {
        ...entry,
        isViewer,
        ownAction: isViewer && entry.activeMember ? ownActionFor(entry.state, input.seasonEnded) : null,
        friendAction: !isViewer && entry.activeMember && input.friendAction ? input.friendAction(entry.participantId) : null,
      };
    });
}

export type PickerSeason = { id: string; name: string; state: SeasonState; mode: "official" | "simulation"; startsOn: string };
export type SeasonOption = { id: string; name: string; simulation: boolean };

/** The competition's seasons for the picker: active first, then the rest newest first. Draft seasons are for admins only. */
export function seasonPicker(seasons: PickerSeason[], viewer: { isAdmin: boolean }): SeasonOption[] {
  return seasons
    .filter((season) => season.state !== "draft" || viewer.isAdmin)
    .sort((a, b) => Number(b.state === "active") - Number(a.state === "active") || b.startsOn.localeCompare(a.startsOn))
    .map((season) => ({ id: season.id, name: season.name, simulation: season.mode === "simulation" }));
}
