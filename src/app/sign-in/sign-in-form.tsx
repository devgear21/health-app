"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";
import { Icon } from "@/ui/icons";

export function SignInForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
    <form className="login-form" onSubmit={submit}>
      <label className="lfield"><Icon name="mail" /><input name="email" type="email" autoComplete="email" placeholder="you@example.com" aria-label="Email address" required /></label>
      <label className="lfield"><Icon name="lock" /><input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Password" aria-label="Password" required />
        <button type="button" className="lfield-eye" aria-label={showPassword ? "Hide what you typed" : "Show what you typed"} aria-pressed={showPassword} onClick={() => setShowPassword(shown => !shown)}><Icon name="eye" /></button>
      </label>
      <div className="login-row"><Link href="/forgot-password">Forgot password?</Link></div>
      <button className="button primary large" disabled={pending} type="submit">
        {pending ? <span className="spin" aria-label="Signing in…" /> : "Sign in"}
      </button>
      <p className="form-message" aria-live="polite">{message}</p>
    </form>
  );
}
