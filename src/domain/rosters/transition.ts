/** Roster rules (ADR 0005): an admin offers a season place; the participant themself accepts, declines or leaves. */

import type { SeasonState } from "./current-season";

export const rosterStates = ["awaiting_reply", "competing", "declined", "left"] as const;
export type RosterState = (typeof rosterStates)[number];

/** How each roster state reads on screen. */
export const rosterStateLabels: Record<RosterState, string> = { competing: "Competing", awaiting_reply: "Awaiting reply", declined: "Declined", left: "Left" };

export type RosterActor = "admin" | "self";
export type AdminRosterAction = "add" | "remove";
export type SelfRosterAction = "accept" | "decline" | "leave";
export type RosterAction = AdminRosterAction | SelfRosterAction;

export type RosterRefusal = "season_ended" | "admin_only" | "participant_only" | "already_on_roster" | "not_on_roster" | "not_allowed_from_state";
/** `next: null` means the participant is no longer on the roster. */
export type RosterTransition = { ok: true; next: RosterState | null } | { ok: false; refusal: RosterRefusal };

/** The participant's own replies: which states each may start from and where it leads. */
const replies = {
  accept: { from: ["awaiting_reply", "declined"], to: "competing" },
  decline: { from: ["awaiting_reply"], to: "declined" },
  leave: { from: ["competing"], to: "left" },
} as const satisfies Record<SelfRosterAction, { from: readonly RosterState[]; to: RosterState }>;

/** The single decision point for every roster change: the new state, or why it is refused. */
export function rosterTransition(input: { current: RosterState | null; actor: RosterActor; action: RosterAction; seasonEnded: boolean }): RosterTransition {
  const { current, actor, action } = input;
  if (input.seasonEnded) return { ok: false, refusal: "season_ended" };
  switch (action) {
    case "add":
      if (actor !== "admin") return { ok: false, refusal: "admin_only" };
      return current === null || current === "left" ? { ok: true, next: "awaiting_reply" } : { ok: false, refusal: "already_on_roster" };
    case "remove":
      if (actor !== "admin") return { ok: false, refusal: "admin_only" };
      return current === null ? { ok: false, refusal: "not_on_roster" } : { ok: true, next: null };
    default: {
      if (actor !== "self") return { ok: false, refusal: "participant_only" };
      if (current === null) return { ok: false, refusal: "not_on_roster" };
      const reply = replies[action];
      return (reply.from as readonly RosterState[]).includes(current) ? { ok: true, next: reply.to } : { ok: false, refusal: "not_allowed_from_state" };
    }
  }
}

/** The replies a participant can make from their roster state: which of Accept, Decline and Leave to offer. */
export function selfRosterReplies(current: RosterState | null, seasonEnded: boolean): SelfRosterAction[] {
  return (["accept", "decline", "leave"] as const).filter((action) => rosterTransition({ current, actor: "self", action, seasonEnded }).ok);
}

/** Rosters can change in draft, approved and active seasons; an ended or archived season's roster is final. */
export function seasonEndedForRoster(state: SeasonState): boolean {
  return state === "ended" || state === "archived";
}
