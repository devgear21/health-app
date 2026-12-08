/** Friendship rules (GLOSSARY: Friend, Friend Request): a mutual, accepted friendship between two people in one competition. */

export type FriendAction = "send" | "cancel" | "accept" | "decline" | "unfriend";

/** What is between the actor and the other person now: a friendship, and the pair's open request (from whom), if any. */
export type FriendPair = { friends: boolean; openRequestFrom: "actor" | "other" | null };

export type FriendRefusal = "self" | "other_competition" | "already_friends" | "request_already_open" | "no_open_request" | "not_friends";

export type FriendDecision = {
  ok: true;
  /** What happens to the pair's request: a new one opens, the open one ends as accepted, cancelled or declined, or none is touched. */
  request: "opened" | "accepted" | "cancelled" | "declined" | null;
  /** Whether the pair are friends afterwards. */
  friends: boolean;
} | { ok: false; refusal: FriendRefusal };

/** The single decision point for every friendship change: what happens to the pair, or why it is refused. */
export function friendDecision(input: { action: FriendAction; pair: FriendPair; self: boolean; sameCompetition: boolean }): FriendDecision {
  const { pair } = input;
  if (input.self) return { ok: false, refusal: "self" };
  if (!input.sameCompetition) return { ok: false, refusal: "other_competition" };
  switch (input.action) {
    case "send":
      if (pair.friends) return { ok: false, refusal: "already_friends" };
      if (pair.openRequestFrom === "actor") return { ok: false, refusal: "request_already_open" };
      // A crossed request: they already asked, so sending is saying yes.
      if (pair.openRequestFrom === "other") return { ok: true, request: "accepted", friends: true };
      return { ok: true, request: "opened", friends: false };
    case "cancel":
      return pair.openRequestFrom === "actor" ? { ok: true, request: "cancelled", friends: pair.friends } : { ok: false, refusal: "no_open_request" };
    case "accept":
      return pair.openRequestFrom === "other" ? { ok: true, request: "accepted", friends: true } : { ok: false, refusal: "no_open_request" };
    case "decline":
      return pair.openRequestFrom === "other" ? { ok: true, request: "declined", friends: pair.friends } : { ok: false, refusal: "no_open_request" };
    case "unfriend":
      return pair.friends ? { ok: true, request: null, friends: false } : { ok: false, refusal: "not_friends" };
  }
}

/** The friend action offered for someone: Add friend, Requested (with Cancel), Respond (Accept or Decline), or Friends. */
export type FriendRelation = "add" | "requested" | "respond" | "friends";

export function friendRelation(pair: FriendPair): FriendRelation {
  if (pair.friends) return "friends";
  if (pair.openRequestFrom === "actor") return "requested";
  if (pair.openRequestFrom === "other") return "respond";
  return "add";
}
