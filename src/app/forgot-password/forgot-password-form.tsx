"use client";

import { useState, type FormEvent } from "react";

import { authClient } from "@/lib/auth-client";

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const data = new FormData(event.currentTarget);
    const result = await authClient.requestPasswordReset({
      email: String(data.get("email") ?? ""),
      redirectTo: "/reset-password",
    });
    setPending(false);
    if (result.error) {
      setMessage("We couldn’t process the request. Please wait a moment and try again.");
      return;
    }
    setSubmitted(true);
  }

  if (submitted) return <div className="success-panel" role="status"><h2>Check your email</h2><p>If the address matches an account, a reset link is on its way.</p></div>;

  return (
    <form className="form-stack" onSubmit={submit}>
      <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
      <button className="button primary" disabled={pending} type="submit">{pending ? "Requesting…" : "Send reset link"}</button>
      <p className="form-message" aria-live="polite">{message}</p>
    </form>
  );
}
