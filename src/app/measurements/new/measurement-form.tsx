"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { acceptedMethods, bodyFatConditions } from "@/domain/evidence/methods";
import { manualEntryBreaksComparability, type ManualPrefill } from "@/domain/integrations/marker-source";

import { guidance, nowLocal, submissions, type Marker, type Submission } from "./form-entries";

/**
 * The form for one marker. The page heading names the marker, so the form offers no way to switch it. When a Device
 * Connection is the marker's source, method and device are pre-filled to match it.
 */
export function MeasurementForm({ initialTimeZone, marker, source }: { initialTimeZone: string; marker: Marker; source?: ManualPrefill & { name: string } }) {
  const [method, setMethod] = useState<string>(source?.method ?? acceptedMethods[marker][0]);
  const [device, setDevice] = useState(source?.deviceModel ?? "");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const [flagged, setFlagged] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    let entries: Submission[];
    try { entries = submissions(new FormData(event.currentTarget), marker); } catch { setMessage("Check the dates and times."); return; }
    setPending(true);
    let anyFlagged = false;
    for (const entry of entries) {
      const response = await fetch("/api/measurements", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...entry, sourceTimeZone: initialTimeZone, sourceEventId: crypto.randomUUID() }),
      });
      if (!response.ok) {
        setPending(false);
        const body = await response.json().catch(() => ({})) as { error?: string };
        setMessage(body.error === "consent_required" ? "Health-data consent is required." : "That couldn't be saved. Check each value and try again.");
        return;
      }
      const body = await response.json().catch(() => ({})) as { status?: string };
      if (body.status === "needs_review") anyFlagged = true;
    }
    setPending(false);
    setFlagged(anyFlagged);
    setSaved(entries.length);
  }

  if (saved !== null) return <div className="success-panel" role="status"><h2>{saved === 1 ? "Reading saved" : `${saved} readings saved`}</h2><p>{flagged ? "One or more values looked unusual, so a reviewer will check them before they count." : marker === "body_weight" ? "It's on your profile. Weight doesn't affect your score." : "It counts towards your score from the next update."}</p><div className="actions"><button className="button primary" onClick={() => setSaved(null)} type="button">Add another</button><Link className="button outline" href="/measurements/new">Log something else</Link></div></div>;

  const methods: readonly string[] = acceptedMethods[marker];
  const breaksComparability = source !== undefined && manualEntryBreaksComparability(source, { method, deviceModel: device });
  return (
    <form className="form-stack" onSubmit={submit}>
      <p className="submission-note"><span>{guidance[marker]}</span></p>
      {source && !breaksComparability && <p className="quiet">Method and device match your {source.name} readings, so this one compares with them.</p>}
      {methods.length > 1 && <label>How was it measured?<select name="method" value={method} onChange={(event) => setMethod(event.target.value)}>{methods.map((option) => <option value={option} key={option}>{option}</option>)}</select></label>}
      {methods.length === 1 && <input type="hidden" name="method" value={methods[0]} />}

      {marker === "vo2_max" && (method === "Treadmill test (FRIEND)" ? <>
        <div className="field-pair">
          <label>Final speed<input name="speed" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
          <label>Unit<select name="speedUnit"><option value="km/h">km/h</option><option value="mph">mph</option></select></label>
        </div>
        <label>Final incline (%)<input name="grade" inputMode="decimal" pattern="\d+(\.\d+)?" defaultValue="0" required /></label>
      </> : <label>VO₂ max (ml/kg/min)<input name="value" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>)}

      {marker === "waist_circumference" && <>
        <details className="submission-note" open><summary><strong>How to measure your waist</strong></summary><ol>
          <li>Stand up straight with your feet together, wearing no more than a thin layer.</li>
          <li>Find the midpoint between the bottom of your lowest rib and the top of your hip bone.</li>
          <li>Wrap the tape around your waist at that point, level all the way round, snug but not squeezing.</li>
          <li>Breathe out normally and read the tape at the end of the breath.</li>
        </ol></details>
        <div className="field-pair">
          <label>First reading<input name="value" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
          <label>Second reading<input name="value2" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
        </div>
        <label>Unit<select name="unit"><option value="cm">cm</option><option value="in">inches</option></select></label>
      </>}

      {marker === "hba1c" && <>
        <div className="field-pair">
          <label>Result<input name="value" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
          <label>Unit<select name="unit"><option value="%">%</option><option value="mmol/mol">mmol/mol</option></select></label>
        </div>
        <fieldset className="choice-group"><legend>Did the lab flag this result as below its range?</legend>
          <label className="choice-card"><input type="radio" name="flaggedLow" value="no" defaultChecked /><span><strong>No</strong></span></label>
          <label className="choice-card"><input type="radio" name="flaggedLow" value="yes" /><span><strong>Yes</strong></span></label>
        </fieldset>
        <fieldset className="choice-group"><legend>Tick any that apply</legend>
          <label className="choice-card"><input type="checkbox" name="reliabilityConcern" /><span><strong>Something may affect this result</strong><small>For example anaemia, recent blood loss or a transfusion, or a haemoglobin variant.</small></span></label>
          <label className="choice-card"><input type="checkbox" name="knownDiabetes" /><span><strong>I have diabetes</strong></span></label>
          <label className="choice-card"><input type="checkbox" name="pregnant" /><span><strong>I&apos;m pregnant</strong></span></label>
        </fieldset>
        <p className="quiet">If any of these apply, your HbA1c is kept out of the competition score. It isn&apos;t counted as zero.</p>
      </>}

      {marker === "resting_heart_rate" && <label>Resting heart rate (bpm)<input name="value" inputMode="numeric" pattern="\d+(\.\d+)?" required /></label>}

      {marker === "body_fat" && <>
        <label>Body fat (%)<input name="value" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
        <label>When did you measure?<select name="conditionKey">{bodyFatConditions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      </>}

      {marker === "body_weight" && <div className="field-pair">
        <label>Weight<input name="value" inputMode="decimal" pattern="\d+(\.\d+)?" required /></label>
        <label>Unit<select name="unit"><option value="kg">kg</option><option value="lb">lb</option></select></label>
      </div>}

      {marker === "sleep" ? <>
        <label>Date you woke up<input name="wakeDate" type="date" required defaultValue={nowLocal().slice(0, 10)} /></label>
        <div className="field-pair">
          <label>Fell asleep<input name="asleepAt" type="time" required /></label>
          <label>Woke up<input name="wokeAt" type="time" required /></label>
        </div>
        <label>Total sleep in hours (optional)<input name="totalSleep" inputMode="decimal" pattern="\d+(\.\d+)?" placeholder="Leave blank to use the times above" /></label>
      </> : <label>When<input name="capturedAt" type="datetime-local" required defaultValue={nowLocal()} /></label>}

      {(source || marker === "vo2_max" || marker === "body_fat" || marker === "resting_heart_rate" || marker === "sleep") && <label>Device (optional)<input name="deviceModel" maxLength={120} placeholder="e.g. Garmin Forerunner 265" value={device} onChange={(event) => setDevice(event.target.value)} /></label>}
      {breaksComparability && <p className="notice" role="status">This reading won&apos;t compare with your {source.name} readings, so this marker&apos;s baseline restarts.</p>}

      <button className="button primary large" disabled={pending} type="submit">{pending ? "Saving…" : "Save reading"}</button>
      <p className="form-message" aria-live="polite">{message}</p>
    </form>
  );
}
