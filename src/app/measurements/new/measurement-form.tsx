"use client";

import { useState, type FormEvent } from "react";

const markerOptions = [
  ["vo2_max", "VO₂ max"],
  ["waist_circumference", "Waist circumference"],
  ["hba1c", "HbA1c"],
  ["blood_pressure", "Blood pressure"],
  ["body_fat", "Body fat"],
  ["sleep", "Sleep duration"],
] as const;

type Marker = (typeof markerOptions)[number][0];

function measurementFrom(form: FormData, marker: Marker) {
  if (marker === "blood_pressure") return {
    marker, systolic: String(form.get("systolic") ?? ""), diastolic: String(form.get("diastolic") ?? ""), unit: "mmHg",
  };
  if (marker === "sleep") return { marker, duration: String(form.get("value") ?? ""), unit: String(form.get("unit") ?? "minutes") };
  return { marker, value: String(form.get("value") ?? ""), unit: String(form.get("unit") ?? "") };
}

function unitOptions(marker: Marker) {
  if (marker === "waist_circumference") return ["cm", "in"];
  if (marker === "hba1c") return ["%", "mmol/mol"];
  if (marker === "sleep") return ["minutes", "hours"];
  if (marker === "vo2_max") return ["ml/kg/min"];
  return ["%"];
}

export function MeasurementForm({ initialTimeZone }: { initialTimeZone: string }) {
  const [marker, setMarker] = useState<Marker>("vo2_max");
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const captured = new Date(String(form.get("capturedAt") ?? ""));
    if (Number.isNaN(captured.getTime())) {
      setPending(false);
      setMessage("Enter a valid capture date and time.");
      return;
    }
    const response = await fetch("/api/measurements", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        measurement: measurementFrom(form, marker),
        capturedAt: captured.toISOString(),
        sourceTimeZone: form.get("sourceTimeZone"),
        method: form.get("method"),
        deviceModel: form.get("deviceModel") || undefined,
        sourceEventId: crypto.randomUUID(),
      }),
    });
    setPending(false);
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      setMessage(body.error === "consent_required" ? "Health-data consent is required." : "The measurement could not be submitted. Check each value and unit.");
      return;
    }
    setComplete(true);
  }

  if (complete) return <div className="success-panel" role="status"><h2>Measurement submitted</h2><p>It is marked provisional and its original value and unit have been preserved.</p><button className="button primary" onClick={() => setComplete(false)} type="button">Add another</button></div>;

  const units = unitOptions(marker);
  return (
    <form className="form-stack" onSubmit={submit}>
      <label>Marker<select name="marker" value={marker} onChange={(event) => setMarker(event.target.value as Marker)}>{markerOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      {marker === "blood_pressure" ? <div className="field-pair">
        <label>Systolic (mmHg)<input name="systolic" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
        <label>Diastolic (mmHg)<input name="diastolic" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
      </div> : <div className="field-pair">
        <label>{marker === "sleep" ? "Duration" : "Value"}<input name="value" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
        <label>Original unit<select name="unit" key={marker}>{units.map((unit) => <option value={unit} key={unit}>{unit}</option>)}</select></label>
      </div>}
      <label>Captured at<input name="capturedAt" type="datetime-local" required /></label>
      <label>Time zone<input name="sourceTimeZone" defaultValue={initialTimeZone} required /></label>
      <label>Measurement method<input name="method" placeholder="e.g. validated wearable estimate" maxLength={100} required /></label>
      <label>Device or instrument (optional)<input name="deviceModel" maxLength={120} /></label>
      <div className="submission-note"><strong>Before submitting</strong><span>Use the value and unit shown by the source. Conversion happens server-side and never replaces the original.</span></div>
      <button className="button primary" disabled={pending} type="submit">{pending ? "Submitting…" : "Submit provisional measurement"}</button>
      <p className="form-message" aria-live="polite">{message}</p>
    </form>
  );
}
