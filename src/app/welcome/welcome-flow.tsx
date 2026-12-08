"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { PillarArt } from "@/ui/pillar-art";

type Step = "consent" | "scoring_profile";

const errorCopy: Record<string, string> = {
  consent_required: "Please accept the privacy note first.",
  invalid_date_of_birth: "Check your date of birth. Scores can only be worked out for ages 20 to 79.",
  locked_during_season: "Your details are locked while a season is running. Ask an admin to correct them.",
  invalid_request: "Check the values and try again.",
};

// Feet and inches are converted to centimetres with one decimal place; the reference tables use centimetres.
function toCentimetres(unit: "cm" | "ftin", cm: string, feet: string, inches: string): string | null {
  if (unit === "cm") return /^\d{2,3}(\.\d{1,3})?$/.test(cm.trim()) ? cm.trim() : null;
  const total = Number(feet) * 12 + Number(inches || "0");
  if (!Number.isFinite(total) || total <= 0) return null;
  return (Math.round(total * 2.54 * 10) / 10).toString();
}

export function WelcomeFlow(props: { alias: string; groupName: string; initialStep: Step }) {
  const [step, setStep] = useState<Step>(props.initialStep);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heightUnit, setHeightUnit] = useState<"cm" | "ftin">("cm");
  const router = useRouter();

  async function post(url: string, body: unknown): Promise<string | null> {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (response.ok) return null;
    if (response.status === 401) { router.push("/sign-in"); return "Your session expired."; }
    const payload = await response.json().catch(() => ({})) as { error?: string };
    return errorCopy[payload.error ?? ""] ?? "Something went wrong. Please try again.";
  }

  async function acceptNotice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true); setError(null);
    const failure = await post("/api/profile/consent", { purpose: "participation", decision: "acknowledged" })
      ?? await post("/api/profile/consent", { purpose: "health_data_processing", decision: "granted" });
    setPending(false);
    if (failure) { setError(failure); return; }
    setStep("scoring_profile");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const heightCm = toCentimetres(heightUnit, String(form.get("heightCm") ?? ""), String(form.get("feet") ?? ""), String(form.get("inches") ?? ""));
    if (!heightCm) { setError("Enter your height."); return; }
    setPending(true); setError(null);
    const failure = await post("/api/profile/scoring-profile", { dateOfBirth: form.get("dateOfBirth"), referenceCategory: form.get("referenceCategory"), heightCm });
    setPending(false);
    if (failure) { setError(failure); return; }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <main className="auth-shell">
      <PillarArt name="spiral" size={148} />
      <section className="auth-card wide">
        {step === "consent" ? <>
          <h1>Welcome, {props.alias}</h1>
          <p className="meta">{props.groupName} · step 1 of 2</p>
          <p className="lede">Before you start, here&apos;s how your data is used.</p>
          <ul className="privacy-note">
            <li>Your measurements are used only to work out your scores in this group.</li>
            <li>Other members see only what your privacy setting allows. By default that&apos;s just your score and rank.</li>
            <li>Scores are a game, not medical advice.</li>
            <li>You can withdraw, download your data or ask for it to be deleted at any time from your profile.</li>
          </ul>
          <form className="form-stack" onSubmit={acceptNotice}>
            <label className="choice-card"><input type="checkbox" name="agree" required /><span><strong>I agree</strong><small>to take part and to my health measurements being used for scoring.</small></span></label>
            {error && <p className="notice" role="alert">{error}</p>}
            <button className="button primary" disabled={pending} type="submit">{pending ? "Saving…" : "Continue"}</button>
          </form>
        </> : <>
          <h1>About you</h1>
          <p className="meta">{props.groupName} · step 2 of 2</p>
          <p className="lede">These set your personal targets. They&apos;re never shown to other members, and they lock when the season starts.</p>
          <form className="form-stack" onSubmit={saveProfile}>
            <label>Date of birth<input name="dateOfBirth" type="date" required max={new Date().toISOString().slice(0, 10)} /></label>
            <fieldset className="choice-group">
              <legend>Sex</legend>
              <label className="choice-card"><input type="radio" name="referenceCategory" value="Female" required /><span><strong>Female</strong></span></label>
              <label className="choice-card"><input type="radio" name="referenceCategory" value="Male" /><span><strong>Male</strong></span></label>
            </fieldset>
            <fieldset className="choice-group">
              <legend>Height</legend>
              <label className="choice-card"><input type="radio" name="heightUnit" checked={heightUnit === "cm"} onChange={() => setHeightUnit("cm")} /><span><strong>Centimetres</strong></span></label>
              <label className="choice-card"><input type="radio" name="heightUnit" checked={heightUnit === "ftin"} onChange={() => setHeightUnit("ftin")} /><span><strong>Feet and inches</strong></span></label>
              {heightUnit === "cm"
                ? <label>Height (cm)<input name="heightCm" inputMode="decimal" required placeholder="175" /></label>
                : <><label>Feet<input name="feet" inputMode="numeric" required placeholder="5" /></label><label>Inches<input name="inches" inputMode="decimal" placeholder="9" /></label></>}
            </fieldset>
            {error && <p className="notice" role="alert">{error}</p>}
            <button className="button primary" disabled={pending} type="submit">{pending ? "Saving…" : "Start competing"}</button>
          </form>
        </>}
      </section>
    </main>
  );
}
