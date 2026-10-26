"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";

export function SignInForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const data = new FormData(event.currentTarget);
    const result = await authClient.signIn.email({
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
      rememberMe: true,
    });
    setPending(false);
    if (result.error) {
      setMessage(result.error.status === 403
        ? "Check your inbox and verify your email before signing in."
        : "We couldn’t sign you in with those details.");
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      <button className="button primary" disabled={pending} type="submit">
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <Link className="form-link" href="/forgot-password">Forgot your password?</Link>
      <p className="form-message" aria-live="polite">{message}</p>
    </form>
  );
}
