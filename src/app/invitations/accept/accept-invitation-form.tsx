"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";

type State = "ready" | "submitting" | "success" | "error";

const subscribeToHash = () => () => undefined;

export function AcceptInvitationForm() {
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => "");
  const timeZone = useSyncExternalStore(subscribeToHash, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => "Etc/UTC");
  const token = new URLSearchParams(hash.slice(1)).get("token") ?? "";
  const [state, setState] = useState<State>("ready");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (token) window.history.replaceState(null, "", "/invitations/accept");
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (data.get("password") !== data.get("confirmPassword")) {
      setMessage("The passwords do not match.");
      return;
    }
    setState("submitting");
    setMessage("");
    const response = await fetch("/api/invitations/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token,
        email: data.get("email"),
        password: data.get("password"),
        alias: data.get("alias"),
        timeZone: data.get("timeZone"),
      }),
    });
    if (!response.ok) {
      setState("error");
      setMessage(response.status === 429
        ? "Too many attempts. Wait a few minutes before trying again."
        : "This invitation is invalid, expired, or has already been used.");
      return;
    }
    const result = await response.json() as { verificationEmailQueued: boolean };
    setState("success");
    setMessage(result.verificationEmailQueued
      ? "Your account is ready. Check your inbox to verify your email before signing in."
      : "Your account is ready, but the verification email is delayed. Use the sign-in page later to request another email.");
  }

  if (state === "success") {
    return <div className="success-panel" role="status"><h2>Invitation accepted</h2><p>{message}</p><a className="button primary" href="/sign-in">Continue to sign in</a></div>;
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <label>Leaderboard alias<input name="alias" autoComplete="nickname" maxLength={80} required /></label>
      <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
      <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" required /></label>
      <label>Time zone<input name="timeZone" defaultValue={timeZone} required /></label>
      <button className="button primary" disabled={state === "submitting" || !token} type="submit">
        {state === "submitting" ? "Creating private account…" : "Accept invitation"}
      </button>
      <p className="form-message" aria-live="polite">{message || (!token ? "This invitation link is incomplete." : "")}</p>
    </form>
  );
}
