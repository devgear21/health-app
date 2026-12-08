import Link from "next/link";

import { PillarArt } from "@/ui/pillar-art";

export default function NotFound() {
  return <main className="auth-shell">
    <Link className="wordmark" href="/">Health Leaderboard</Link>
      <PillarArt name="spiral" />
    <section className="auth-card">
      <h1>Page not found</h1>
      <p className="lede">This address doesn&apos;t match a page. It may have moved, or the link may be mistyped.</p>
      <div className="actions"><Link className="button primary" href="/dashboard">Go to home</Link></div>
    </section>
  </main>;
}
