import type { RosterState } from "@/domain/rosters/transition";

/**
 * A reply notice is derived from something open that waits on the participant's answer (a roster place awaiting a reply;
 * later, an incoming friend request). Nothing is stored: the notice disappears by itself once the thing it comes from
 * changes. Each carries the two requests the dashboard sends for Accept and Decline.
 */
export type ReplyNoticeKind = "roster_invite";

/** A same-origin JSON POST the notice sends when the participant answers. */
export type NoticeReply = { href: string; body: Record<string, string> };

export type ReplyNotice = {
  /** Stable across page loads: `<kind>:<id of what it comes from>`. */
  id: string;
  kind: ReplyNoticeKind;
  text: string;
  simulation: boolean;
  accept: NoticeReply;
  decline: NoticeReply;
};

function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

type RosterPlaceForNotice = {
  seasonId: string; seasonName: string; mode: "simulation" | "official";
  startsOn: string; endsOn: string; state: RosterState; seasonEnded: boolean;
};

/** One notice per roster place still awaiting the participant's reply in a season that has not ended, naming its current dates. */
export function rosterInviteNotices(places: readonly RosterPlaceForNotice[]): ReplyNotice[] {
  return places.filter((place) => place.state === "awaiting_reply" && !place.seasonEnded).map((place) => {
    const href = `/api/seasons/${place.seasonId}/roster`;
    return {
      id: `roster_invite:${place.seasonId}`,
      kind: "roster_invite",
      text: `You've been added to ${place.seasonName} (${shortDate(place.startsOn)} to ${shortDate(place.endsOn)}). Do you want to compete?`,
      simulation: place.mode === "simulation",
      accept: { href, body: { action: "accept" } },
      decline: { href, body: { action: "decline" } },
    };
  });
}
