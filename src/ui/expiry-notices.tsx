"use client";

import { useState } from "react";

type Notice = { id: string; kind: "warning" | "expired"; text: string; simulation: boolean };

/** The participant's undismissed expiry notices on the home screen, each with a dismiss button. */
export function ExpiryNotices({ notices }: { notices: Notice[] }) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const open = notices.filter((notice) => !dismissed.includes(notice.id));
  if (!open.length) return null;

  async function dismiss(id: string) {
    const response = await fetch(`/api/notices/${id}/dismiss`, { method: "POST" });
    setFailed(!response.ok);
    if (response.ok) setDismissed((ids) => [...ids, id]);
  }

  return <section className="expiry-notices" aria-label="Readings that stop counting">
    {open.map((notice) => <p className={`home-note expiry-notice is-${notice.kind}`} key={notice.id}>
      <span>{notice.simulation && <strong>Simulation: </strong>}{notice.text}</span>
      <button type="button" className="button ghost" onClick={() => dismiss(notice.id)}>Dismiss</button>
    </p>)}
    {failed && <p className="meta" role="alert">That notice could not be dismissed. Try again.</p>}
  </section>;
}
