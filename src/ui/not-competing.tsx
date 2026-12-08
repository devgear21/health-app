"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Home in place of the standings when the viewer isn't competing in the current season, with Accept when their roster place allows it. */
export function NotCompeting({ seasonId, seasonName, canAccept }: { seasonId: string; seasonName: string; canAccept: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function accept() {
    setPending(true);
    const response = await fetch(`/api/seasons/${seasonId}/roster`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "accept" }) });
    setPending(false);
    setFailed(!response.ok);
    if (response.ok) router.refresh();
  }

  return <section className="panel empty-state">
    <h1>You&apos;re not competing in {seasonName}</h1>
    <p>{canAccept ? "Accept your place to be scored and shown on the boards." : "Only players competing in the season are scored and shown on the boards."} You can still log readings.</p>
    <div className="actions">
      {canAccept && <button type="button" className="button primary" disabled={pending} onClick={accept}>Accept</button>}
      <Link className={`button ${canAccept ? "outline" : "primary"}`} href="/measurements/new">Log a reading</Link>
    </div>
    {failed && <p className="meta" role="alert">Your place could not be accepted. Try again.</p>}
  </section>;
}
