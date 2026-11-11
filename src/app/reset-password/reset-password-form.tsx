"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { authClient } from "@/lib/auth-client";

export function ResetPasswordForm({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    if (password !== String(data.get("confirmPassword") ?? "")) {
      setMessage("The passwords do not match.");
      return;
    }
    setPending(true);
    const result = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (result.error) {
      setMessage("This link is invalid or expired. Request a new reset link.");
      return;
    }
    setComplete(true);
  }

  if (complete) return <div className="success-panel" role="status"><h2>Password updated</h2><p>Your other sessions were signed out.</p><Link className="button primary" href="/sign-in">Sign in</Link></div>;

  return (
    <form className="form-stack" onSubmit={submit}>
      <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
      <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" required /></label>
      <button className="button primary" disabled={pending} type="submit">{pending ? "Updating…" : "Update password"}</button>
      <p className="form-message" aria-live="polite">{message}</p>
    </form>
  );
}
