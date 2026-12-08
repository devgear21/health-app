import Link from "next/link";

import { PillarArt } from "@/ui/pillar-art";

import { ForgotPasswordForm } from "./forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <main className="auth-shell">
      <Link className="wordmark" href="/">Health Leaderboard</Link>
      <PillarArt name="triangle" />
      <section className="auth-card">
        <h1>Reset your password</h1>
        <p className="meta">Account recovery</p>
        <p>Enter your account email. If it matches an account, we’ll send a time-limited reset link.</p>
        <ForgotPasswordForm />
        <Link className="form-link" href="/sign-in">Return to sign in</Link>
      </section>
    </main>
  );
}
