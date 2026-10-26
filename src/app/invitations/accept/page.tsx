import Link from "next/link";

import { AcceptInvitationForm } from "./accept-invitation-form";

export default function AcceptInvitationPage() {
  return (
    <main className="auth-shell">
      <Link className="wordmark" href="/">Health Leaderboard</Link>
      <section className="auth-card wide" aria-labelledby="accept-heading">
        <p className="eyebrow">Invitation-only pilot</p>
        <h1 id="accept-heading">Create your private account</h1>
        <p className="lede">Choose the alias peers will see. Your email and scoring profile remain private.</p>
        <AcceptInvitationForm />
      </section>
    </main>
  );
}
