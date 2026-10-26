import Link from "next/link";

import { SignInForm } from "./sign-in-form";

export default function SignInPage() {
  return (
    <main className="auth-shell">
      <Link className="wordmark" href="/">Health Leaderboard</Link>
      <section className="auth-card" aria-labelledby="sign-in-heading">
        <p className="eyebrow">Private group access</p>
        <h1 id="sign-in-heading">Welcome back</h1>
        <p className="lede">Sign in with the verified email address linked to your invitation.</p>
        <SignInForm />
        <p className="quiet">Accounts can only be created from a valid invitation. There is no public registration.</p>
      </section>
    </main>
  );
}
