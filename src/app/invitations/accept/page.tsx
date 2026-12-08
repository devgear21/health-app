import Link from "next/link";

import { PillarArt } from "@/ui/pillar-art";

import { AcceptInvitationForm } from "./accept-invitation-form";

export default function AcceptInvitationPage() {
  return (
    <main className="auth-shell">
      <Link className="wordmark" href="/">Health Leaderboard</Link>
      <PillarArt name="spiral" />
      <section className="auth-card wide" aria-labelledby="accept-heading">
        <h1 id="accept-heading">Create your private account</h1>
        <p className="meta">Invitation-only pilot</p>
        <p className="lede">Choose the alias peers will see. Your email and scoring profile remain private.</p>
        <AcceptInvitationForm />
      </section>
    </main>
  );
}
