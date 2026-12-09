"use client";

import { useState, type FormEvent } from "react";
import { formatDateTime } from "@/domain/dates";

type Outcome = "approved_for_execution" | "retained_under_exception" | "request_invalid";
type RequestRow = { id: string; participantId: string; alias: string; reason: string; state: "pending" | "resolved"; outcome: Outcome | null; resolutionRationale: string | null; createdAt: string; resolvedAt: string | null; executionPolicyVersion: string | null; executionSummary: unknown; executedAt: string | null };

export function DataRightsAdmin({ groupId, initialRequests }: { groupId: string; initialRequests: RequestRow[] }) {
  const [requests, setRequests] = useState(initialRequests);
  const [message, setMessage] = useState("Every resolution requires a specific rationale and is appended to the audit trail.");
  const [pending, setPending] = useState<string | null>(null);
  async function resolve(event: FormEvent<HTMLFormElement>, requestId: string) {
    event.preventDefault(); setPending(requestId);
    const values = new FormData(event.currentTarget);
    const response = await fetch(`/api/admin/groups/${groupId}/deletion-requests/${requestId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ outcome: values.get("outcome"), rationale: values.get("rationale") }) });
    setPending(null);
    const body = await response.json().catch(() => ({})) as { outcome?: Outcome; resolvedAt?: string };
    if (!response.ok || !body.outcome || !body.resolvedAt) { setMessage("The request could not be resolved. Refresh and confirm it is still pending."); return; }
    setRequests((rows) => rows.map((row) => row.id === requestId ? { ...row, state: "resolved", outcome: body.outcome!, resolvedAt: body.resolvedAt!, resolutionRationale: String(values.get("rationale")) } : row));
    setMessage("The outcome and rationale were recorded. Approved-for-execution still requires the controlled erasure procedure.");
  }
  async function execute(event: FormEvent<HTMLFormElement>, requestId: string) {
    event.preventDefault(); setPending(`execute:${requestId}`);
    const values = new FormData(event.currentTarget);
    const response = await fetch(`/api/admin/groups/${groupId}/deletion-requests/${requestId}/execute`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ policyVersion: values.get("policyVersion"), confirmation: values.get("confirmation") }) });
    setPending(null);
    const body = await response.json().catch(() => ({})) as { executedAt?: string; summary?: unknown; error?: string };
    if (!response.ok || !body.executedAt) { setMessage(`Execution refused: ${(body.error ?? "unknown_error").replaceAll("_", " ")}.`); return; }
    setRequests((rows) => rows.map((row) => row.id === requestId ? { ...row, executedAt: body.executedAt!, executionPolicyVersion: String(values.get("policyVersion")), executionSummary: body.summary } : row));
    setMessage("Controlled erasure completed and was recorded in the immutable request audit history.");
  }
  return <><p className="notice" aria-live="polite">{message}</p><section className="panel"><div className="section-heading"><div><h2>Deletion requests</h2><p className="meta">Review queue</p></div><span className="count">{requests.filter((row) => row.state === "pending").length}</span></div><div className="operation-list">{requests.map((row) => <article key={row.id}><div><strong>{row.alias}</strong><small>Requested {formatDateTime(row.createdAt)}</small><p>{row.reason}</p>{row.state === "resolved" && <p className="quiet">{row.outcome?.replaceAll("_", " ")}: {row.resolutionRationale}</p>}{row.executedAt && <p className="notice">Executed {formatDateTime(row.executedAt)} under {row.executionPolicyVersion}.</p>}</div>{row.state === "pending" ? <form className="form-stack" onSubmit={(event) => resolve(event, row.id)}><label>Outcome<select name="outcome" required defaultValue=""><option value="" disabled>Select an outcome</option><option value="approved_for_execution">Approved for controlled execution</option><option value="retained_under_exception">Retained under lawful exception</option><option value="request_invalid">Request invalid</option></select></label><label>Retention or decision rationale<textarea name="rationale" minLength={1} maxLength={2000} required /></label><button className="button primary" disabled={pending === row.id} type="submit">{pending === row.id ? "Recording…" : "Record outcome"}</button></form> : row.outcome === "approved_for_execution" && !row.executedAt ? <form className="form-stack" onSubmit={(event) => execute(event, row.id)}><label>Approved retention-policy version<input name="policyVersion" required /></label><label>Type ERASE_APPROVED_PARTICIPANT_DATA<input name="confirmation" required pattern="ERASE_APPROVED_PARTICIPANT_DATA" /></label><button className="button danger" disabled={pending === `execute:${row.id}`} type="submit">{pending === `execute:${row.id}` ? "Executing…" : "Execute controlled erasure"}</button></form> : <span className="status active">resolved</span>}</article>)}{requests.length === 0 && <p className="empty-state">No deletion requests have been submitted.</p>}</div></section></>;
}
