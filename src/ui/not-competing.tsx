"use client";

import Link from "next/link";
import { useState } from "react";

import { usePostAndRefresh } from "@/ui/use-post-and-refresh";

/** Home in place of the standings when the viewer isn't competing in the current season, with Accept when their roster place allows it. */
export function NotCompeting({ seasonId, seasonName, canAccept }: { seasonId: string; seasonName: string; canAccept: boolean }) {
  const { post, pending } = usePostAndRefresh();
  const [failed, setFailed] = useState(false);

  async function accept() {
    const response = await post(`/api/seasons/${seasonId}/roster`, { action: "accept" });
    setFailed(!response?.ok);
  }

  return <section className="panel empty-state">
    <h1>You&apos;re not competing in {seasonName}</h1>
    <p>{canAccept ? "Accept your place to be scored and shown on the boards." : "Only participants competing in the season are scored and shown on the boards."} You can still log readings.</p>
    <div className="actions">
      {canAccept && <button type="button" className="button primary" disabled={pending} onClick={accept}>Accept</button>}
      <Link className={`button ${canAccept ? "outline" : "primary"}`} href="/measurements/new">Log a reading</Link>
    </div>
    {failed && <p className="meta" role="alert">Your place could not be accepted. Try again.</p>}
    <p className="meta"><Link href={`/seasons/${seasonId}/participants`}>See everyone in this season</Link></p>
  </section>;
}
