"use client";

import { useMemo, useState, type FormEvent } from "react";
import { formatDateTime } from "@/domain/dates";

type Decision = "eligible" | "rejected" | "not_comparable" | "outside_scope";
type Review = { decision: string; reason: string; flags: string[]; reviewerId: string; createdAt: string };
type QueueItem = {
  id: string;
  participantAlias: string;
  marker: string;
  source: string;
  provenance: string;
  originalPayload: string;
  originalUnit: string;
  normalizedPayload: string;
  intakeFlags: string[];
  capturedAt: string;
  sourceTimeZone: string | null;
  method: string;
  deviceModel: string | null;
  submittedAt: string;
  currentDecision: string;
  files: Array<{ id: string; fileName: string; mediaType: string; byteSize: number }>;
  history: Review[];
};

export function EvidenceQueue(props: { groupId: string; groupName: string; initialItems: QueueItem[] }) {
  const [items, setItems] = useState(props.initialItems);
  const [filter, setFilter] = useState<"pending" | "all">("pending");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [message, setMessage] = useState("Decisions are append-only and require a reason.");
  const visible = useMemo(() => filter === "all" ? items : items.filter((item) => item.currentDecision === "needs_review"), [filter, items]);

  async function review(event: FormEvent<HTMLFormElement>, measurementId: string) {
    event.preventDefault();
    setPendingId(measurementId);
    const form = event.currentTarget;
    const data = new FormData(form);
    const decision = String(data.get("decision") ?? "") as Decision;
    const reason = String(data.get("reason") ?? "");
    const flags = String(data.get("flags") ?? "").split(",").map((flag) => flag.trim()).filter(Boolean);
    const response = await fetch(`/api/reviewer/groups/${props.groupId}/measurements/${measurementId}/reviews`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision, reason, flags }),
    });
    setPendingId(null);
    if (!response.ok) {
      setMessage(response.status === 409 ? "This measurement was corrected. Refresh the queue and review the replacement." : "The review could not be recorded.");
      return;
    }
    const result = await response.json() as { decision: string; flags: string[]; createdAt: string };
    setItems((current) => current.map((item) => item.id === measurementId ? {
      ...item,
      currentDecision: result.decision,
      history: [{ decision: result.decision, reason, flags: result.flags, reviewerId: "You", createdAt: result.createdAt }, ...item.history],
    } : item));
    setMessage(`${decision.replaceAll("_", " ")} decision recorded in the audit trail.`);
    form.reset();
  }

  return <main className="admin-shell">
    <header className="admin-header"><div><h1>Review readings</h1><p className="meta">{props.groupName}</p><p className="lede">Flagged readings wait here for a reviewer’s decision.</p></div><div className="segmented filter-switch" role="group" aria-label="Queue filter"><button type="button" aria-pressed={filter === "pending"} onClick={() => setFilter("pending")}>Flagged</button><button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button></div></header>
    <p className="notice" aria-live="polite">{message}</p>
    <div className="review-list">
      {visible.map((item) => <article className="panel review-card" key={item.id}>
        <div className="review-summary"><div><h2>{item.marker.replaceAll("_", " ")}</h2><p className="meta">{item.participantAlias}</p><p><strong>Original:</strong> {item.originalPayload} {item.originalUnit}</p><p><strong>Canonical:</strong> {item.normalizedPayload}</p></div><span className={`status ${item.currentDecision}`}>{item.currentDecision.replaceAll("_", " ")}</span></div>
        <dl className="review-meta"><div><dt>Captured</dt><dd>{formatDateTime(item.capturedAt)} ({item.sourceTimeZone ?? "zone unavailable"})</dd></div><div><dt>Source</dt><dd>{item.source} · {item.provenance.replaceAll("_", " ")}</dd></div><div><dt>Method</dt><dd>{item.method}{item.deviceModel ? ` · ${item.deviceModel}` : ""}</dd></div><div><dt>Intake flags</dt><dd>{item.intakeFlags.join(", ") || "None"}</dd></div></dl>
        {item.files.length > 0 && <div className="review-files"><strong>Linked private evidence</strong>{item.files.map((file) => <a href={`/api/evidence-files/${file.id}`} key={file.id}>{file.fileName} <small>({file.mediaType}, {Math.ceil(file.byteSize / 1024)} KB)</small></a>)}</div>}
        <form className="review-form" onSubmit={(event) => review(event, item.id)}>
          <label>Decision<select name="decision" defaultValue="eligible"><option value="eligible">Eligible</option><option value="not_comparable">Not comparable</option><option value="outside_scope">Outside scope</option><option value="rejected">Rejected</option></select></label>
          <label>Review flags<input name="flags" placeholder="Comma-separated codes" /></label>
          <label className="reason-field">Reason<textarea name="reason" minLength={1} maxLength={1000} required /></label>
          <button className="button primary" disabled={pendingId === item.id} type="submit">{pendingId === item.id ? "Recording…" : "Record decision"}</button>
        </form>
        {item.history.length > 0 && <details className="review-history"><summary>{item.history.length} prior decision{item.history.length === 1 ? "" : "s"}</summary>{item.history.map((review, index) => <div key={`${review.createdAt}-${index}`}><strong>{review.decision.replaceAll("_", " ")}</strong><span>{review.reason}</span><small>{formatDateTime(review.createdAt)}</small></div>)}</details>}
      </article>)}
      {visible.length === 0 && <section className="panel empty-state"><strong>No measurements in this view</strong><p>Pending self-reported evidence will appear here after submission.</p></section>}
    </div>
  </main>;
}
