"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { structuredImportColumns } from "@/contracts/imports";

type Batch = {
  id: string;
  schemaVersion: string;
  fileHash: string;
  state: string;
  totalRows: number;
  importedRows: number;
  replayedRows: number;
  failedRows: number;
  createdAt: string;
  completedAt: string | null;
};

const failureCopy: Record<string, string> = {
  column_count: "Wrong number of columns",
  invalid_row: "Invalid identifier, time, time zone, or required field",
  invalid_measurement: "Marker value or unit does not match the v1 contract",
  participant_not_found: "Participant is not in this group",
  inactive_participant: "Participant is inactive",
  consent_required: "Health-data processing consent is not active",
  idempotency_conflict: "Provider event ID was reused with different content",
  persistence_error: "The row could not be stored; retry with a new file after review",
};

export function ImportAdmin(props: {
  groupId: string;
  groupName: string;
  batches: Batch[];
  failures: Array<{ batchId: string; line: number; errorCode: string }>;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("Imports are validated row by row. A failed row never blocks valid rows in the same file.");
  const router = useRouter();

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const form = event.currentTarget;
    const response = await fetch(`/api/admin/groups/${props.groupId}/imports`, { method: "POST", body: new FormData(form) });
    const body = await response.json().catch(() => ({ error: "invalid_response" })) as { error?: string; replay?: boolean; importedRows?: number; replayedRows?: number; failedRows?: number };
    setPending(false);
    if (!response.ok) {
      setMessage(`Import rejected: ${(body.error ?? "unknown_error").replaceAll("_", " ")}. No measurements were added from this request.`);
      return;
    }
    setMessage(body.replay
      ? "This exact file was already processed. The existing batch was returned without duplicating measurements."
      : `Import completed: ${body.importedRows ?? 0} added, ${body.replayedRows ?? 0} replayed, ${body.failedRows ?? 0} failed.`);
    form.reset();
    router.refresh();
  }

  return <main className="admin-shell">
    <header className="admin-header"><div><Link className="wordmark" href="/">Health Leaderboard</Link><p className="eyebrow">{props.groupName}</p><h1>Structured imports</h1><p className="lede">Upload provider-neutral CSV evidence without changing scoring rules or publication state.</p></div><div className="evidence-actions"><Link className="button ghost" href="/admin/operations">Operations</Link><Link className="button ghost" href="/admin/seasons">Seasons</Link></div></header>
    <p className="notice" aria-live="polite">{message}</p>
    <div className="admin-grid import-layout">
      <section className="panel" aria-labelledby="upload-heading">
        <p className="eyebrow">Contract health-measurements-v1</p><h2 id="upload-heading">Upload CSV</h2>
        <form className="form-stack" onSubmit={upload}>
          <label>Structured measurement file<input name="file" type="file" accept=".csv,text/csv" required /></label>
          <button className="button primary" disabled={pending} type="submit">{pending ? "Importing…" : "Validate and import"}</button>
        </form>
        <p className="privacy-note">Maximum 2 MB and 5,000 rows. The operational log stores hashes, counts, line numbers and bounded error categories—not raw submitted values.</p>
        <details className="contract-details"><summary>Required column order</summary><code>{structuredImportColumns.join(",")}</code><p>Blood pressure uses systolic and diastolic; other markers use value. Empty optional cells must remain as comma-separated columns.</p></details>
      </section>
      <section className="panel" aria-labelledby="batch-heading">
        <div className="section-heading"><div><p className="eyebrow">Operations</p><h2 id="batch-heading">Recent batches</h2></div><span className="count">{props.batches.length}</span></div>
        <div className="import-batches">{props.batches.map((batch) => <article key={batch.id}>
          <div><strong>{batch.schemaVersion}</strong><small>{new Date(batch.createdAt).toLocaleString()} · hash {batch.fileHash}…</small></div>
          <span className={`status ${batch.state}`}>{batch.state.replaceAll("_", " ")}</span>
          <dl><div><dt>Added</dt><dd>{batch.importedRows}</dd></div><div><dt>Replayed</dt><dd>{batch.replayedRows}</dd></div><div><dt>Failed</dt><dd>{batch.failedRows}</dd></div><div><dt>Total</dt><dd>{batch.totalRows}</dd></div></dl>
          {props.failures.filter((failure) => failure.batchId === batch.id).length > 0 && <details><summary>Failed rows</summary><ul>{props.failures.filter((failure) => failure.batchId === batch.id).map((failure) => <li key={failure.line}>Line {failure.line}: {failureCopy[failure.errorCode] ?? "Import validation failed"}</li>)}</ul></details>}
        </article>)}{props.batches.length === 0 && <div className="empty-state"><strong>No imports yet</strong><p>Completed and partially failed batches will appear here.</p></div>}</div>
      </section>
    </div>
  </main>;
}
