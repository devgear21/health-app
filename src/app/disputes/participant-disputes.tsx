"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { AppBar } from "@/ui/app-bar";

type Dispute = { id: string; kind: string; subject: string; description: string; state: string; measurementId: string | null; createdAt: string; resolvedAt: string | null; events: Array<{ actorId: string; action: string; message: string; createdAt: string }> };

export function ParticipantDisputes(props: { userId: string; measurements: Array<{ id: string; label: string }>; initialDisputes: Dispute[] }) {
  const [items, setItems] = useState(props.initialDisputes);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("Requests preserve the original measurement and every response.");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true);
    const form = event.currentTarget; const data = new FormData(form);
    const response = await fetch("/api/disputes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: data.get("kind"), measurementId: data.get("measurementId") || undefined, subject: data.get("subject"), description: data.get("description") }) });
    setPending(false);
    if (!response.ok) { setMessage("The request could not be submitted."); return; }
    const result = await response.json() as { id: string; state: string; createdAt: string };
    const description = String(data.get("description"));
    setItems((current) => [{ id: result.id, state: result.state, kind: String(data.get("kind")), subject: String(data.get("subject")), description, measurementId: String(data.get("measurementId")) || null, createdAt: result.createdAt, resolvedAt: null, events: [{ actorId: props.userId, action: "submitted", message: description, createdAt: result.createdAt }] }, ...current]);
    form.reset(); setMessage("Request submitted and recorded in the audit trail.");
  }

  return <><AppBar active="you" /><main className="admin-shell"><header className="admin-header"><div><h1>Your requests</h1><p className="meta">Correction & review</p></div><Link className="button ghost" href="/profile/settings">Back to profile</Link></header><p className="notice" aria-live="polite">{message}</p>
    <section className="panel"><h2>Open a request</h2><form className="dispute-form" onSubmit={submit}><label>Request type<select name="kind"><option value="correction_request">Fix one of my readings</option><option value="evidence_dispute">Challenge a reviewer&apos;s decision</option></select></label><label>Related reading<select name="measurementId" defaultValue=""><option value="">Not about one reading</option>{props.measurements.map((row) => <option value={row.id} key={row.id}>{row.label}</option>)}</select></label><label>Subject<input name="subject" maxLength={160} required /></label><label className="description-field">Description<textarea name="description" maxLength={4000} required /></label><button className="button primary" disabled={pending}>{pending ? "Submitting…" : "Submit request"}</button></form></section>
    <section className="dispute-list">{items.map((item) => <article className="panel dispute-card" key={item.id}><div className="section-heading"><div><h2>{item.subject}</h2><p className="meta">{item.kind.replaceAll("_", " ")}</p></div><span className={`status ${item.state}`}>{item.state}</span></div><div className="timeline">{item.events.map((event, index) => <div key={`${event.createdAt}-${index}`}><span className="timeline-dot"/><div><strong>{event.actorId === props.userId ? "You" : "Staff"} · {event.action}</strong><p>{event.message}</p><small>{new Date(event.createdAt).toLocaleString()}</small></div></div>)}</div></article>)}{items.length === 0 && <div className="panel empty-state">No requests yet.</div>}</section>
  </main></>;
}
