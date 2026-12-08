"use client";

import { useState } from "react";

import type { FriendAction, FriendRelation } from "@/domain/friends/decision";
import { usePostAndRefresh } from "@/ui/use-post-and-refresh";

const failures: Record<FriendAction, string> = {
  send: "Could not send. Try again.", cancel: "Could not cancel. Try again.", accept: "Could not accept. Try again.",
  decline: "Could not decline. Try again.", unfriend: "Could not unfriend. Try again.",
};

/**
 * The friend action for another participant: Add friend, Requested (with Cancel), Respond (Accept or Decline), or Friends.
 * With `allowUnfriend`, Friends also offers Unfriend after a confirmation step; the other person is never told.
 * `quiet` keeps Accept off the strong pill, for lists where every row would otherwise carry one.
 */
export function FriendButton({ participantId, alias, relation: initial, allowUnfriend = false, quiet = false }: { participantId: string; alias: string; relation: FriendRelation; allowUnfriend?: boolean; quiet?: boolean }) {
  const [relation, setRelation] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState<FriendAction | null>(null);
  const { post, pending } = usePostAndRefresh();

  async function act(action: FriendAction) {
    const response = await post(`/api/friends/${participantId}`, { action });
    if (!response?.ok) { setFailed(action); return; }
    setFailed(null);
    setConfirming(false);
    setRelation(((await response.json()) as { relation: FriendRelation }).relation);
  }

  const error = failed && <small role="alert">{failures[failed]}</small>;
  if (relation === "add") return <span className="row-action"><button type="button" className="button outline" disabled={pending} onClick={() => act("send")}>Add friend</button>{error}</span>;
  if (relation === "requested") return <span className="row-action" role="group" aria-label={`Friend request to ${alias}`}>
    <span><small>Requested</small><button type="button" className="button ghost" disabled={pending} onClick={() => act("cancel")}>Cancel</button></span>{error}
  </span>;
  if (relation === "respond") return <span className="row-action" role="group" aria-label={`${alias} sent you a friend request`}>
    <span><button type="button" className="button ghost" disabled={pending} onClick={() => act("decline")}>Decline</button><button type="button" className={`button ${quiet ? "outline" : "primary"}`} disabled={pending} onClick={() => act("accept")}>Accept</button></span>{error}
  </span>;
  if (!allowUnfriend) return <span className="row-action"><small className="friend-badge">Friends</small></span>;
  if (!confirming) return <span className="row-action"><span><small className="friend-badge">Friends</small><button type="button" className="button ghost" onClick={() => setConfirming(true)}>Unfriend</button></span></span>;
  return <span className="row-action is-confirming" role="group" aria-label={`Unfriend ${alias}?`}>
    <small>Unfriend {alias}? They won&apos;t be told.</small>
    <span><button type="button" className="button ghost" disabled={pending} onClick={() => setConfirming(false)}>Keep</button><button type="button" className="button primary" disabled={pending} onClick={() => act("unfriend")}>Unfriend</button></span>
    {error}
  </span>;
}
