"use client";

import { useState, type FormEvent } from "react";

export function EvidenceFileForm(props: { maxBytes: number; measurements: Array<{ id: string; label: string }> }) {
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || file.size > props.maxBytes) {
      setPending(false);
      setMessage(`Choose a file no larger than ${Math.floor(props.maxBytes / 1024 / 1024)} MB.`);
      return;
    }
    const response = await fetch("/api/evidence-files", { method: "POST", body: form });
    setPending(false);
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      setMessage(body.error === "consent_required" ? "Both file and health-data consent are required." : body.error === "file_too_large" ? "The file exceeds the upload limit." : "The file was rejected. Use a genuine PDF, JPEG, PNG, or UTF-8 CSV file.");
      return;
    }
    setComplete(true);
  }

  if (complete) return <div className="success-panel" role="status"><h2>Evidence stored privately</h2><p>The integrity hash and upload event were recorded. A reviewer can access it only through an audited request.</p><button className="button primary" onClick={() => setComplete(false)} type="button">Upload another</button></div>;

  return <form className="form-stack" onSubmit={submit}>
    <label>File<input name="file" type="file" accept="application/pdf,image/jpeg,image/png,text/csv,.pdf,.jpg,.jpeg,.png,.csv" required /></label>
    <label>Related measurement (optional)<select name="measurementId" defaultValue=""><option value="">General evidence</option>{props.measurements.map((row) => <option value={row.id} key={row.id}>{row.label}</option>)}</select></label>
    <div className="submission-note"><strong>Accepted private formats</strong><span>PDF, JPEG, PNG, or UTF-8 CSV up to {Math.floor(props.maxBytes / 1024 / 1024)} MB. File signatures are checked; changing an extension does not change its type.</span></div>
    <button className="button primary" disabled={pending} type="submit">{pending ? "Uploading…" : "Upload private evidence"}</button>
    <p className="form-message" aria-live="polite">{message}</p>
  </form>;
}
