"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { authClient } from "@/lib/auth-client";
import { AppBar } from "@/ui/app-bar";
import { Icon } from "@/ui/icons";

type PrivacyPreset = "score_rank" | "marker_scores" | "approved_measurements";
type ConsentPurpose = "participation" | "health_data_processing" | "evidence_files";
type ConsentDecision = "acknowledged" | "granted" | "withdrawn";

const consentCopy: Record<ConsentPurpose, { title: string; description: string }> = {
  participation: {
    title: "Participation notice",
    description: "Acknowledge the rules and privacy notice for this invitation-only group.",
  },
  health_data_processing: {
    title: "Health data processing",
    description: "Allow approved health measurements to be processed for scoring and review.",
  },
  evidence_files: {
    title: "Evidence files",
    description: "Let me upload lab or medical reports. Only reviewers can open them.",
  },
};

export function ProfileSettings(props: {
  groupName: string;
  adminLinks: Array<{ href: string; label: string }>;
  email: string;
  participantId: string;
  initialHasPhoto: boolean;
  initialProfile: { alias: string; timeZone: string; privacyPreset: PrivacyPreset };
  initialDecisions: Partial<Record<ConsentPurpose, ConsentDecision>>;
  noticeVersion: string;
  canEditScoring: boolean;
  currentWeight: null | { value: string; capturedAt: string };
  scoringProfile: null | {
    version: number;
    ageBand: string;
    dateOfBirth: string | null;
    referenceCategory: string;
    verifiedHeightCm: string;
    effectiveFrom: string;
  };
  seasonStatus: null | {
    name: string;
    mode: string;
    state: string;
    startsOn: string;
    endsOn: string;
    publicationId: string | null;
    publishedAt: string | null;
    eligibility: string | null;
  };
  recentEvidence: Array<{ id: string; marker: string; value: string; source: string; capturedAt: string; status: string }>;
  evidenceFiles: Array<{ id: string; fileName: string; mediaType: string; byteSize: number; createdAt: string }>;
  deletionRequest: null | { id: string; state: "pending" | "resolved"; outcome: "approved_for_execution" | "retained_under_exception" | "request_invalid" | null; createdAt: string; resolvedAt: string | null };
}) {
  const [profile, setProfile] = useState(props.initialProfile);
  const [decisions, setDecisions] = useState(props.initialDecisions);
  const [message, setMessage] = useState("Your private settings are visible only to you and authorized administrators.");
  const [pending, setPending] = useState<string | null>(null);
  const [hasPhoto, setHasPhoto] = useState(props.initialHasPhoto);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [deletionRequest, setDeletionRequest] = useState(props.deletionRequest);
  const router = useRouter();

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("profile");
    const response = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(profile),
    });
    setPending(null);
    if (!response.ok) {
      setMessage(response.status === 401 ? "Your session expired. Sign in again." : "Your profile could not be saved. Check the values and try again.");
      return;
    }
    setMessage("Profile settings saved and recorded in the audit trail.");
  }

  async function saveScoringProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending("scoring");
    const response = await fetch("/api/profile/scoring-profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dateOfBirth: form.get("dateOfBirth"), referenceCategory: form.get("referenceCategory"), heightCm: form.get("heightCm") }),
    });
    setPending(null);
    if (!response.ok) {
      setMessage(response.status === 409 ? "Your details are locked while a season is running. Request a correction instead." : "Your details could not be saved. Check the values and try again.");
      return;
    }
    setMessage("Your details were saved. The earlier version is kept in your history.");
    router.refresh();
  }

  async function recordDecision(purpose: ConsentPurpose, decision: ConsentDecision) {
    setPending(purpose);
    const response = await fetch("/api/profile/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ purpose, decision }),
    });
    setPending(null);
    if (!response.ok) {
      setMessage(response.status === 401 ? "Your session expired. Sign in again." : "The consent decision could not be recorded.");
      return;
    }
    setDecisions((current) => ({ ...current, [purpose]: decision }));
    setMessage(`${consentCopy[purpose].title}: ${decision}. The event was added to your consent history.`);
  }

  async function uploadPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending("photo"); const form=event.currentTarget; const response=await fetch("/api/profile/photo",{method:"POST",body:new FormData(form)}); setPending(null);
    if(!response.ok){const body=await response.json().catch(()=>({error:"invalid_file"})) as {error?:string};setMessage(`Photo could not be saved: ${body.error?.replaceAll("_"," ")}.`);return;}
    setHasPhoto(true);setPhotoRevision(value=>value+1);setMessage("Profile photo saved without changing your participant or score history.");form.reset();
  }
  async function removePhoto(){setPending("photo");const response=await fetch("/api/profile/photo",{method:"DELETE"});setPending(null);if(!response.ok){setMessage("Photo could not be removed.");return;}setHasPhoto(false);setMessage("Profile photo removed. Your score history is unchanged.");}

  async function requestDeletion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const reason = new FormData(form).get("reason");
    setPending("deletion");
    const response = await fetch("/api/profile/deletion-request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason }) });
    setPending(null);
    const body = await response.json().catch(() => ({})) as { id?: string; state?: "pending"; createdAt?: string };
    if (!response.ok || !body.id || !body.createdAt) { setMessage(response.status === 409 ? "A deletion request is already pending." : "The deletion request could not be recorded."); return; }
    setDeletionRequest({ id: body.id, state: "pending", outcome: null, createdAt: body.createdAt, resolvedAt: null });
    setMessage("Your deletion request was recorded for authorized review. No audit or legally retained record was silently erased.");
    form.reset();
  }

  return (
    <><AppBar active="you" /><main className="settings-shell">
      <header className="settings-header">
        <div>
          <h1>Privacy & profile</h1>
          <p className="meta">{props.groupName}</p>
          <p className="lede">Manage how you appear to peers and review your private scoring attributes.</p>
        </div>
        <button className="button ghost" onClick={() => authClient.signOut({ fetchOptions: { onSuccess: () => { router.push("/sign-in"); router.refresh(); } } })}>Sign out</button>
      </header>

      <p className="notice" aria-live="polite">{message}</p>

      <div className="data-actions"><div><strong>Your data</strong><span>Download your history or request a correction without rewriting prior records.</span></div><div className="evidence-actions"><Link className="button ghost" href="/disputes">Correction requests</Link><a className="button ghost" href="/api/profile/export">Download my data</a></div></div>

      {props.adminLinks.length > 0 && <nav className="data-actions" aria-label="Group admin"><div><strong>Group admin</strong><span>Run the group: invite friends, set up seasons and review readings.</span></div><div className="evidence-actions">{props.adminLinks.map((link) => <Link key={link.href} className="button ghost" href={link.href}>{link.label}</Link>)}</div></nav>}

      <section className="panel" aria-labelledby="deletion-heading">
        <h2 id="deletion-heading">Request deletion</h2>
        <p>A request starts an authorized review against the approved retention policy. Audit, dispute, published-result, or legally required records may need to be retained with a documented rationale.</p>
        {deletionRequest?.state === "pending" ? <p className="notice"><strong>Pending since {new Date(deletionRequest.createdAt).toLocaleDateString()}.</strong> An authorized operator must record an outcome.</p> : <>
          {deletionRequest?.state === "resolved" && <p className="quiet">Most recent outcome: {deletionRequest.outcome?.replaceAll("_", " ")} · {deletionRequest.resolvedAt ? new Date(deletionRequest.resolvedAt).toLocaleDateString() : "date unavailable"}</p>}
          <form className="form-stack" onSubmit={requestDeletion}><label>Why are you requesting deletion?<textarea name="reason" minLength={1} maxLength={1000} required /></label><button className="button ghost danger" disabled={pending === "deletion"} type="submit">{pending === "deletion" ? "Submitting…" : "Submit deletion request"}</button></form>
        </>}
      </section>

      <div className="settings-grid">
        <section className="panel" aria-labelledby="profile-heading">
          <h2 id="profile-heading">Your profile</h2>
          <p className="quiet">Signed in as {props.email}</p>
          <p className="quiet">Current weight: {props.currentWeight ? <><strong>{props.currentWeight.value}</strong> · {new Date(props.currentWeight.capturedAt).toLocaleDateString()}</> : <Link href="/measurements/new">not recorded yet</Link>} <small>(not part of your score)</small></p>
          <div className="photo-setting"><div className="profile-photo">{hasPhoto?<Image key={photoRevision} src={`/api/participants/${props.participantId}/photo?v=${photoRevision}`} alt={`${profile.alias}'s profile`} width={88} height={88} unoptimized/>:<span aria-hidden="true">{profile.alias.slice(0,2).toUpperCase()}</span>}</div><form onSubmit={uploadPhoto}><label>Optional profile photo<input name="file" type="file" accept="image/jpeg,image/png" required/></label><div className="evidence-actions"><button className="button ghost" disabled={pending==="photo"} type="submit">{pending==="photo"?"Saving…":"Upload photo"}</button>{hasPhoto&&<button className="text-button danger" disabled={pending==="photo"} onClick={removePhoto} type="button">Remove</button>}</div><small>JPEG or PNG, up to 2 MB. Visible only to active members of this group.</small></form></div>
          <form className="form-stack" onSubmit={saveProfile}>
            <label>Display alias<input value={profile.alias} maxLength={80} required onChange={(event) => setProfile({ ...profile, alias: event.target.value })} /></label>
            <label>IANA time zone<input value={profile.timeZone} required placeholder="Asia/Karachi" onChange={(event) => setProfile({ ...profile, timeZone: event.target.value })} /></label>
            <fieldset className="choice-group">
              <legend>What peers may see</legend>
              {([
                ["score_rank", "Score and rank", "The minimum view: alias, overall score, and rank."],
                ["marker_scores", "Marker scores", "Also share individual marker scores, without source measurements."],
                ["approved_measurements", "Approved measurements", "Also share the readings behind your score (never body weight)."],
              ] as const).map(([value, title, description]) => (
                <label className="choice-card" key={value}>
                  <input type="radio" name="privacyPreset" value={value} checked={profile.privacyPreset === value} onChange={() => setProfile({ ...profile, privacyPreset: value })} />
                  <span><strong>{title}</strong><small>{description}</small></span>
                </label>
              ))}
            </fieldset>
            <button className="button primary" disabled={pending === "profile"} type="submit">{pending === "profile" ? "Saving…" : "Save profile"}</button>
          </form>
        </section>

        <section className="panel" aria-labelledby="scoring-heading">
          <h2 id="scoring-heading">Scoring profile</h2>
          {props.scoringProfile ? <dl className="detail-list">
            <div><dt>Date of birth</dt><dd>{props.scoringProfile.dateOfBirth ?? `Age band ${props.scoringProfile.ageBand}`}</dd></div>
            <div><dt>Sex</dt><dd>{props.scoringProfile.referenceCategory}</dd></div>
            <div><dt>Height</dt><dd>{Number(props.scoringProfile.verifiedHeightCm)} cm</dd></div>
            <div><dt>Since</dt><dd>{new Date(props.scoringProfile.effectiveFrom).toLocaleDateString()}</dd></div>
          </dl> : <div className="empty-state"><strong>Not set yet</strong><p>Add your date of birth, sex and height so your targets can be worked out.</p></div>}
          {props.canEditScoring ? <form className="form-stack" onSubmit={saveScoringProfile}>
            <label>Date of birth<input name="dateOfBirth" type="date" required defaultValue={props.scoringProfile?.dateOfBirth ?? ""} /></label>
            <label>Sex<select name="referenceCategory" required defaultValue={props.scoringProfile?.referenceCategory ?? ""}><option value="" disabled>Choose…</option><option value="Female">Female</option><option value="Male">Male</option></select></label>
            <label>Height (cm)<input name="heightCm" inputMode="decimal" required defaultValue={props.scoringProfile ? String(Number(props.scoringProfile.verifiedHeightCm)) : ""} /></label>
            <button className="button ghost" disabled={pending === "scoring"} type="submit">{pending === "scoring" ? "Saving…" : "Save details"}</button>
          </form> : <p className="quiet">Locked while the season is running. <Link href="/disputes">Request a correction</Link> if something is wrong.</p>}
          <p className="privacy-note">These attributes are never included in the peer-facing profile, regardless of your sharing preset.</p>
        </section>

        <section className="panel season-status-panel" aria-labelledby="season-status-heading">
          <h2 id="season-status-heading">Current season</h2>
          {props.seasonStatus ? <>
            <dl className="detail-list">
              <div><dt>Season</dt><dd>{props.seasonStatus.name}</dd></div>
              {props.seasonStatus.mode === "simulation" && <div><dt>Type</dt><dd>Practice season: results don&apos;t count</dd></div>}
              <div><dt>Dates</dt><dd>{props.seasonStatus.startsOn}–{props.seasonStatus.endsOn}{props.seasonStatus.state === "ended" ? " (ended)" : ""}</dd></div>
              <div><dt>You</dt><dd>{props.seasonStatus.eligibility === "eligible" ? "On the board" : props.seasonStatus.eligibility ? "Not on the board yet" : "No update yet"}</dd></div>
            </dl>
            <div className="evidence-actions">
              <Link className="button primary" href="/dashboard">My score</Link>
              <Link className="button ghost" href="/leaderboard">Leaderboard</Link>
            </div>
          </> : <div className="empty-state"><strong>No season yet</strong><p>Your profile and readings stay saved while the group sets up its next season.</p></div>}
        </section>

        <section className="panel consent-panel" aria-labelledby="consent-heading">
          <div className="section-heading"><div><h2 id="consent-heading">Consent choices</h2><p className="meta">Notice {props.noticeVersion}</p></div></div>
          <p>Each choice creates a dated history event. Withdrawal is recorded immediately; related operational or retention steps may require administrator follow-up.</p>
          <div className="consent-list">
            {(Object.keys(consentCopy) as ConsentPurpose[]).map((purpose) => {
              const affirmative = purpose === "participation" ? "acknowledged" : "granted";
              const current = decisions[purpose];
              return <article className="consent-row" key={purpose}>
                <div><h3>{consentCopy[purpose].title}</h3><p>{consentCopy[purpose].description}</p><span className={`status ${current === "withdrawn" ? "revoked" : current ? "active" : "expired"}`}>{current ?? "not recorded"}</span></div>
                <div className="consent-actions">
                  <button className="button primary" disabled={pending === purpose || current === affirmative} onClick={() => recordDecision(purpose, affirmative)} type="button">{purpose === "participation" ? "Acknowledge" : "Grant"}</button>
                  <button className="button ghost danger" disabled={pending === purpose || current === "withdrawn"} onClick={() => recordDecision(purpose, "withdrawn")} type="button">Withdraw</button>
                </div>
              </article>;
            })}
          </div>
        </section>

        <section className="panel evidence-panel" aria-labelledby="evidence-heading">
          <div className="section-heading"><div><h2 id="evidence-heading">Your reports</h2></div><div className="evidence-actions"><Link className="button ghost" href="/evidence-files/new">Upload report</Link><Link className="button primary" href="/measurements/new">Add measurement</Link></div></div>
          <p>Readings you enter show as Self-reported. Attach a lab or medical report to a reading to mark it Verified.</p>
          <div className="evidence-list">
            {props.recentEvidence.map((row) => <article className="evidence-row" key={row.id}>
              <div><strong>{row.marker.replaceAll("_", " ")}</strong><span>{row.value}</span></div>
              <div><span className={`status ${row.status}`}>{row.status.replaceAll("_", " ")}</span><small>{new Date(row.capturedAt).toLocaleString()} · {row.source}</small></div>
            </article>)}
            {props.recentEvidence.length === 0 && <div className="empty-state"><strong>No measurements yet</strong><p>Add a manual measurement after granting health-data processing consent.</p></div>}
          </div>
          <h3>Private files</h3>
          <div className="file-list">
            {props.evidenceFiles.map((file) => <a className="file-row" href={`/api/evidence-files/${file.id}`} key={file.id}><span><strong>{file.fileName}</strong><small>{file.mediaType} · {Math.ceil(file.byteSize / 1024)} KB · {new Date(file.createdAt).toLocaleDateString()}</small></span><span aria-hidden="true">Download <Icon name="arrow-down" size={14} /></span></a>)}
            {props.evidenceFiles.length === 0 && <p className="quiet">No reports uploaded yet.</p>}
          </div>
        </section>
      </div>
    </main></>
  );
}
