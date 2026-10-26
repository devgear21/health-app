import Link from "next/link";

import { ResetPasswordForm } from "./reset-password-form";

export default async function ResetPasswordPage(props: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await props.searchParams;
  const invalid = error === "INVALID_TOKEN" || !token;
  return (
    <main className="auth-shell">
      <Link className="wordmark" href="/">Health Leaderboard</Link>
      <section className="auth-card">
        <p className="eyebrow">Account recovery</p>
        <h1>{invalid ? "Reset link unavailable" : "Choose a new password"}</h1>
        {invalid ? <>
          <p>This reset link is invalid or has expired. Request a new link to continue.</p>
          <Link className="button primary" href="/forgot-password">Request another link</Link>
        </> : <ResetPasswordForm token={token} />}
      </section>
    </main>
  );
}
