"use client";

import { useState } from "react";

import type { OwnRosterAction } from "@/domain/rosters/participants-view";
import { usePostAndRefresh } from "@/ui/use-post-and-refresh";

/** The viewer's own roster reply: Accept straight away, or Leave season after a confirmation step. */
export function RosterReply({ seasonId, action }: { seasonId: string; action: OwnRosterAction }) {
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const { post, pending } = usePostAndRefresh();

  async function reply() {
    const response = await post(`/api/seasons/${seasonId}/roster`, { action });
    setFailed(!response?.ok);
    if (response?.ok) setConfirming(false);
  }

  const error = failed && <small role="alert">{action === "accept" ? "Could not accept. Try again." : "Could not leave. Try again."}</small>;
  if (action === "accept") return <span className="row-action"><button type="button" className="button primary" disabled={pending} onClick={reply}>Accept</button>{error}</span>;
  if (!confirming) return <span className="row-action"><button type="button" className="button outline" onClick={() => setConfirming(true)}>Leave season</button></span>;
  return <span className="row-action is-confirming" role="group" aria-label="Leave this season?">
    <small>Stop competing? You can only come back if an admin adds you again.</small>
    <span><button type="button" className="button ghost" disabled={pending} onClick={() => setConfirming(false)}>Stay</button><button type="button" className="button primary" disabled={pending} onClick={reply}>Leave</button></span>
    {error}
  </span>;
}
