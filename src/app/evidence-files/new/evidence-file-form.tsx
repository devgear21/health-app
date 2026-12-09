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
    try {
      const response = await fetch("/api/evidence-files", { method: "POST", body: form });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        setMessage(body.error === "consent_required" ? "Turn on report uploads under Consent choices on your profile first."
          : body.error === "file_too_large" ? `That file is over ${Math.floor(props.maxBytes / 1024 / 1024)} MB.`
          : body.error === "invalid_measurement" ? "That reading can't be linked. Choose another or leave it unlinked."
          : body.error === "invalid_file" ? "That file couldn't be read as a PDF, JPEG, PNG or CSV."
          : "The report couldn't be saved. Try again.");
        return;
      }
      setComplete(true);
    } catch {
      setMessage("The report couldn't be uploaded. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  if (complete) return <div className="success-panel" role="status"><h2>Report saved</h2><p>Only you and the group&apos;s reviewers can open it.</p><button className="button primary" onClick={() => setComplete(false)} type="button">Upload another</button></div>;

  return <form className="form-stack" onSubmit={submit}>
    <label>File<input name="file" type="file" accept="application/pdf,image/jpeg,image/png,text/csv,.pdf,.jpg,.jpeg,.png,.csv" required /></label>
    <label>Related measurement (optional)<select name="measurementId" defaultValue=""><option value="">Not linked to a reading</option>{props.measurements.map((row) => <option value={row.id} key={row.id}>{row.label}</option>)}</select></label>
    <div className="submission-note"><strong>Accepted private formats</strong><span>PDF, JPEG, PNG, or UTF-8 CSV up to {Math.floor(props.maxBytes / 1024 / 1024)} MB. File signatures are checked; changing an extension does not change its type.</span></div>
    <button className="button primary" disabled={pending} type="submit">{pending ? "Uploading…" : "Upload report"}</button>
    <p className="form-message" aria-live="polite">{message}</p>
  </form>;
}
