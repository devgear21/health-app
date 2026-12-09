"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { formatDate, formatDateTime } from "@/domain/dates";
import { authClient } from "@/lib/auth-client";
import { displayScore } from "@/domain/leaderboard/projection";
import { preparePhoto } from "@/ui/prepare-photo";
import { Avatar } from "@/ui/avatar";
import { Icon } from "@/ui/icons";

import type { WhoopConnectOutcome } from "@/contracts/devices";

import { DevicesSection, type DeviceCard } from "./devices-section";

const dayMonth = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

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
  devices: DeviceCard[];
  /** `?whoop=` from the WHOOP connect round trip, shown once on the Devices card. */
  whoopOutcome?: WhoopConnectOutcome;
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
    overallRank: number | null;
    overallScore: string | null;
    healthScore: string | null;
    improvementScore: string | null;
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

  // Two forms edit `profile`. Each saves only its own fields on top of the last saved values, so one form never
  // saves (or fails on) the other form's unsaved edits.
  const [savedProfile, setSavedProfile] = useState(props.initialProfile);
  async function saveProfile(event: FormEvent<HTMLFormElement>, part: "privacy" | "identity") {
    event.preventDefault();
    const next = part === "privacy"
      ? { ...savedProfile, privacyPreset: profile.privacyPreset }
      : { ...savedProfile, alias: profile.alias, timeZone: profile.timeZone };
    setPending(part);
    const response = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    setPending(null);
    if (!response.ok) {
      setMessage(response.status === 401 ? "Your session expired. Sign in again." : "Your profile could not be saved. Check the values and try again.");
      return;
    }
    setSavedProfile(next);
    setMessage(part === "privacy" ? "Saved. Friends now see what you chose." : "Profile settings saved and recorded in the audit trail.");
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
      const code = response.status === 400 ? ((await response.json().catch(() => null)) as { error?: string } | null)?.error : undefined;
      setMessage(response.status === 409 ? "Your details are locked while a season is running. Request a correction instead."
        : code === "invalid_date_of_birth" ? "Check your date of birth. Scores can only be worked out for ages 20 to 79."
        : "Your details could not be saved. Check the values and try again.");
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
    const resumed = purpose === "health_data_processing" && decision === "granted" && decisions.health_data_processing !== "granted";
    const connected = new Set(props.devices.filter((device) => device.connected).map((device) => device.provider));
    // Wearable sync resumes: WHOOP re-sends the paused days itself, Apple needs the participant to re-export them.
    const resumeNote = resumed
      ? `${connected.has("whoop") ? " WHOOP will re-send your last 30 days." : ""}${connected.has("apple_hae") ? " In Health Auto Export, run “Export now” for the last 30 days." : ""}`
      : "";
    setDecisions((current) => ({ ...current, [purpose]: decision }));
    setMessage(`${consentCopy[purpose].title}: ${decision}. The event was added to your consent history.${resumeNote}`);
  }

  async function uploadPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const chosen = new FormData(form).get("file");
    if (!(chosen instanceof File) || chosen.size === 0) { setMessage("Choose a photo first."); return; }
    setPending("photo");
    try {
      const body = new FormData();
      body.set("file", await preparePhoto(chosen));
      const response = await fetch("/api/profile/photo", { method: "POST", body });
      if (!response.ok) {
        const { error } = await response.json().catch(() => ({ error: "invalid_file" })) as { error?: string };
        setMessage(error === "file_too_large" ? "That photo is too large. Choose one under 2 MB."
          : error === "invalid_file" ? "That photo couldn't be read. Choose a JPEG or PNG image."
          : "Your photo couldn't be saved. Try again.");
        return;
      }
      setHasPhoto(true); setPhotoRevision((value) => value + 1); setMessage("Profile photo saved without changing your participant or score history."); form.reset();
    } catch {
      setMessage("Your photo couldn't be saved. Check your connection and try again.");
    } finally {
      setPending(null);
    }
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

  const season = props.seasonStatus;
  const signOut = () => authClient.signOut({ fetchOptions: { onSuccess: () => { router.push("/sign-in"); router.refresh(); } } });
  return (
    <><main className="settings-shell">
      <header className="cover-card">
        <span className="cover" aria-hidden="true" />
        <div className="cover-body">
          <span className="you-photo"><Avatar participantId={props.participantId} alias={profile.alias} hasPhoto={hasPhoto} size={88} revision={photoRevision} me /><a className="edit-dot" href="#photo" aria-label="Change photo"><Icon name="pencil" size={16} /></a></span>
          <h1>{profile.alias}</h1>
          <p className="meta">{props.groupName}{season ? `, ${season.name}` : ""}</p>
          <div className="cover-actions"><Link className="button" href="/history"><Icon name="history" size={18} />All readings</Link><a className="button primary" href="#photo">Edit profile</a></div>
        </div>
      </header>

      {season?.overallRank != null && season.overallScore !== null && <div className="stat-strip" style={{ marginTop: "1.25rem" }} aria-label="Your standing">
        <div><strong>#{season.overallRank}</strong><span>Rank</span></div>
        <div><strong>{displayScore(season.overallScore)}</strong><span>Overall</span></div>
        <div><strong>{season.healthScore === null ? "—" : displayScore(season.healthScore)}</strong><span>Health</span></div>
        <div><strong>{season.improvementScore === null ? "—" : displayScore(season.improvementScore)}</strong><span>Improvement</span></div>
      </div>}

      <p className="notice" aria-live="polite" style={{ marginTop: "1.25rem" }}>{message}</p>

      <section className="you-section" aria-labelledby="season-status-heading">
        <p className="section-lead">This season</p>
        <h2 id="season-status-heading">Current season</h2>
        {season ? <div className="panel season-status-panel">
          <dl className="detail-list">
            <div><dt>Season</dt><dd>{season.name}</dd></div>
            {season.mode === "simulation" && <div><dt>Type</dt><dd>Practice season: results don&apos;t count</dd></div>}
            <div><dt>Dates</dt><dd>{dayMonth(season.startsOn)} – {dayMonth(season.endsOn)}{season.state === "ended" ? " (ended)" : ""}</dd></div>
            <div><dt>You</dt><dd>{season.eligibility === "eligible" ? "On the board" : season.eligibility ? "Not on the board yet" : "No update yet"}</dd></div>
          </dl>
          <div className="evidence-actions"><Link className="button primary" href="/dashboard">My score</Link><Link className="button outline" href={`/participants/${props.participantId}`}>How friends see me</Link></div>
        </div> : <div className="empty-state"><strong>No season yet</strong><p>Your profile and readings stay saved while the group sets up its next season.</p></div>}
      </section>

      <section className="you-section" aria-labelledby="privacy-heading">
        <p className="section-lead">Privacy</p>
        <h2 id="privacy-heading">What friends see</h2>
        <form className="form-stack" style={{ marginTop: 0 }} onSubmit={(event) => saveProfile(event, "privacy")}>
          <fieldset className="choice-group">
            <legend className="sr-only">What peers may see</legend>
            {([
              ["score_rank", "Score and rank only", "Friends see where you stand, nothing else."],
              ["marker_scores", "Score and marker scores", "Friends also see the score each marker earns you, without your readings."],
              ["approved_measurements", "Everything", "Friends also see the readings behind your score. Never your weight."],
            ] as const).map(([value, title, description]) => (
              <label className="choice-card" key={value}>
                <input type="radio" name="privacyPreset" value={value} checked={profile.privacyPreset === value} onChange={() => setProfile({ ...profile, privacyPreset: value })} />
                <span><strong>{title}</strong><small>{description}</small></span>
              </label>
            ))}
          </fieldset>
          <button className="button primary" disabled={pending === "privacy"} type="submit">{pending === "privacy" ? "Saving…" : "Save what friends see"}</button>
        </form>
      </section>

      <section className="you-section" aria-labelledby="profile-heading">
        <p className="section-lead">Account</p>
        <h2 id="profile-heading">Your profile</h2>
        <div className="panel" id="photo">
          <p className="quiet" style={{ marginTop: 0 }}>Signed in as {props.email}</p>
          <div className="photo-setting"><div className="profile-photo"><Avatar participantId={props.participantId} alias={profile.alias} hasPhoto={hasPhoto} size={68} revision={photoRevision} me /></div><form onSubmit={uploadPhoto}><label>Profile photo<input name="file" type="file" accept="image/*" required /></label><div className="evidence-actions"><button className="button outline" disabled={pending === "photo"} type="submit">{pending === "photo" ? "Saving…" : "Save photo"}</button>{hasPhoto && <button className="text-button danger" disabled={pending === "photo"} onClick={removePhoto} type="button">Remove</button>}</div><small>Any photo from your phone or computer; it is resized before upload. Only people in your group can see it.</small></form></div>
          <form className="form-stack" onSubmit={(event) => saveProfile(event, "identity")}>
            <label>Display name<input value={profile.alias} maxLength={80} required onChange={(event) => setProfile({ ...profile, alias: event.target.value })} /></label>
            <label>Time zone<input value={profile.timeZone} required placeholder="Europe/London" onChange={(event) => setProfile({ ...profile, timeZone: event.target.value })} /></label>
            <button className="button primary" disabled={pending === "identity"} type="submit">{pending === "identity" ? "Saving…" : "Save profile"}</button>
          </form>
          <p className="privacy-note">Current weight: {props.currentWeight ? <><strong>{props.currentWeight.value}</strong> · {formatDate(props.currentWeight.capturedAt)}</> : <Link href="/measurements/new?marker=body_weight">not recorded yet</Link>}. Shown on your profile, never part of your score.</p>
        </div>

        <details className="panel" style={{ marginTop: ".75rem" }}>
          <summary><span id="scoring-heading">Profile details</span></summary>
          <p className="quiet">Date of birth, sex and height set fair targets for you.</p>
          {props.scoringProfile ? <dl className="detail-list">
            <div><dt>Date of birth</dt><dd>{props.scoringProfile.dateOfBirth ?? `Age band ${props.scoringProfile.ageBand}`}</dd></div>
            <div><dt>Sex</dt><dd>{props.scoringProfile.referenceCategory}</dd></div>
            <div><dt>Height</dt><dd>{Number(props.scoringProfile.verifiedHeightCm)} cm</dd></div>
            <div><dt>Since</dt><dd>{formatDate(props.scoringProfile.effectiveFrom)}</dd></div>
          </dl> : <div className="empty-state"><strong>Not set yet</strong><p>Add your date of birth, sex and height so your targets can be worked out.</p></div>}
          {props.canEditScoring ? <form className="form-stack" onSubmit={saveScoringProfile}>
            <label>Date of birth<input name="dateOfBirth" type="date" required defaultValue={props.scoringProfile?.dateOfBirth ?? ""} /></label>
            <label>Sex<select name="referenceCategory" required defaultValue={props.scoringProfile?.referenceCategory ?? ""}><option value="" disabled>Choose…</option><option value="Female">Female</option><option value="Male">Male</option></select></label>
            <label>Height (cm)<input name="heightCm" inputMode="decimal" required defaultValue={props.scoringProfile ? String(Number(props.scoringProfile.verifiedHeightCm)) : ""} /></label>
            <button className="button outline" disabled={pending === "scoring"} type="submit">{pending === "scoring" ? "Saving…" : "Save details"}</button>
          </form> : <p className="quiet"><Icon name="lock" size={14} /> Locked while the season is running. <Link href="/disputes">Request a correction</Link> if something is wrong.</p>}
          <p className="privacy-note">These details are never shown to friends, whatever you choose above.</p>
        </details>

        <details className="panel" style={{ marginTop: ".75rem" }}>
          <summary><span id="consent-heading">Consent choices</span></summary>
          <p className="quiet">Notice {props.noticeVersion}. Each choice is saved with its date. Withdrawing takes effect straight away; some follow-up may need your group admin.</p>
          <div className="consent-list">
            {(Object.keys(consentCopy) as ConsentPurpose[]).map((purpose) => {
              const affirmative = purpose === "participation" ? "acknowledged" : "granted";
              const current = decisions[purpose];
              return <article className="consent-row" key={purpose}>
                <div><h3>{consentCopy[purpose].title}</h3><p>{consentCopy[purpose].description}</p><span className={`status ${current === "withdrawn" ? "revoked" : current ? "active" : "expired"}`}>{current ?? "not recorded"}</span></div>
                <div className="consent-actions">
                  <button className="button primary" disabled={pending === purpose || current === affirmative} onClick={() => recordDecision(purpose, affirmative)} type="button">{purpose === "participation" ? "Acknowledge" : "Grant"}</button>
                  <button className="button outline danger" disabled={pending === purpose || current === "withdrawn"} onClick={() => recordDecision(purpose, "withdrawn")} type="button">Withdraw</button>
                </div>
              </article>;
            })}
          </div>
        </details>
      </section>

      {props.devices.length > 0 && <DevicesSection devices={props.devices} whoopOutcome={props.whoopOutcome} syncPaused={decisions.health_data_processing !== "granted"} />}

      <section className="you-section" aria-labelledby="data-heading">
        <p className="section-lead">Readings and files</p>
        <h2 id="data-heading">Profile and data</h2>
        <nav className="list-card" aria-label="Your data">
          <a className="list-row" href="/api/profile/export"><span><strong>Download my data</strong><small>All your readings and scores as a file</small></span><Icon name="chevron-right" size={18} /></a>
          <Link className="list-row" href="/history"><span><strong>Your readings</strong><small>Every reading and its review status</small></span><Icon name="chevron-right" size={18} /></Link>
          <Link className="list-row" href="/evidence-files/new"><span><strong>Attach a report</strong><small>Lab or medical reports mark a reading verified</small></span><Icon name="chevron-right" size={18} /></Link>
          <Link className="list-row" href="/disputes"><span><strong>Correction requests</strong><small>Spotted a mistake? Ask your group admin</small></span><Icon name="chevron-right" size={18} /></Link>
        </nav>
        {props.adminLinks.length > 0 && <><p className="section-lead" style={{ marginTop: "1.75rem" }}>You run this group</p><nav className="list-card" aria-label="Group admin">{props.adminLinks.map((link) => <Link key={link.href} className="list-row" href={link.href}><span><strong>{link.label}</strong></span><Icon name="chevron-right" size={18} /></Link>)}</nav></>}

        <details className="panel evidence-panel" style={{ marginTop: ".75rem" }}>
          <summary><span id="evidence-heading">Recent readings and reports</span></summary>
          <div className="evidence-list">
            {props.recentEvidence.map((row) => <article className="evidence-row" key={row.id}>
              <div><strong>{row.marker.replaceAll("_", " ")}</strong><span>{row.value}</span></div>
              <div><span className={`status ${row.status}`}>{row.status.replaceAll("_", " ")}</span><small>{formatDateTime(row.capturedAt)} · {row.source}</small></div>
            </article>)}
            {props.recentEvidence.length === 0 && <div className="empty-state"><strong>No readings yet</strong><p>Log a reading after granting health-data consent.</p></div>}
          </div>
          <h3>Private files</h3>
          <div className="file-list">
            {props.evidenceFiles.map((file) => <a className="file-row" href={`/api/evidence-files/${file.id}`} key={file.id}><span><strong>{file.fileName}</strong><small>{file.mediaType} · {Math.ceil(file.byteSize / 1024)} KB · {formatDate(file.createdAt)}</small></span><span aria-hidden="true">Download <Icon name="arrow-down" size={14} /></span></a>)}
            {props.evidenceFiles.length === 0 && <p className="quiet">No reports uploaded yet.</p>}
          </div>
        </details>
      </section>

      <button className="button outline sign-out" onClick={signOut} type="button">Sign out</button>

      <details className="panel" style={{ marginTop: "1rem" }}>
        <summary><span id="deletion-heading" className="danger">Delete my account</span></summary>
        <p className="quiet">A request starts a review by your group admin against the retention policy. Audit, dispute, published-result, or legally required records may need to be kept, with the reason written down.</p>
        {deletionRequest?.state === "pending" ? <p className="notice"><strong>Pending since {formatDate(deletionRequest.createdAt)}.</strong> Your group admin must record an outcome.</p> : <>
          {deletionRequest?.state === "resolved" && <p className="quiet">Most recent outcome: {deletionRequest.outcome?.replaceAll("_", " ")} · {deletionRequest.resolvedAt ? formatDate(deletionRequest.resolvedAt) : "date unavailable"}</p>}
          <form className="form-stack" onSubmit={requestDeletion}><label>Why are you requesting deletion?<textarea name="reason" minLength={1} maxLength={1000} required /></label><button className="button outline danger" disabled={pending === "deletion"} type="submit">{pending === "deletion" ? "Submitting…" : "Submit deletion request"}</button></form>
        </>}
      </details>
    </main></>
  );
}
