import Link from "next/link";
import { connection } from "next/server";

import { env } from "@/server/env";

export default async function Home() {
  // Rendered per request so the data-mode note follows the running deployment, not the build machine.
  await connection();
  return (
    <main className="home-shell">
      <nav><span className="wordmark">Health Leaderboard</span><Link className="button ghost" href="/sign-in">Sign in</Link></nav>
      <section className="hero">
        <div>
          <p className="eyebrow">Private · invitation only · research informed</p>
          <h1>Progress you can measure.<br /><em>Privacy you can trust.</em></h1>
          <p className="lede">A health competition for a small group of friends: score points for being healthy and for getting healthier.</p>
          <div className="actions"><Link className="button primary" href="/sign-in">Sign in to your group</Link><a className="button ghost" href="#how-it-works">How it works</a></div>
        </div>
        <aside className="score-card" aria-label="Illustrative score card">
          <p className="score-label">Your overall score</p><strong className="score">82.4</strong><span className="trend">↑ 4.8 this season</span>
          <div className="score-bars"><span style={{ width: "88%" }} /><span style={{ width: "72%" }} /><span style={{ width: "80%" }} /></div>
          <p className="quiet">Illustrative example</p>
        </aside>
      </section>
      <section className="principles" id="how-it-works" aria-labelledby="principles-heading">
        <div><p className="eyebrow">Designed for a trusted circle</p><h2 id="principles-heading">Competition without oversharing</h2></div>
        <div className="principle-grid"><article><span>01</span><h3>Fair for everyone</h3><p>Everyone is scored by the same rules, and unusually big jumps get a second look.</p></article><article><span>02</span><h3>You choose visibility</h3><p>Friends see only what you choose: your score, your marker scores, or your readings too.</p></article><article><span>03</span><h3>No public signup</h3><p>Every account begins with a bound, expiring invitation from a group administrator.</p></article></div>
      </section>
      {env.APP_DATA_MODE === "synthetic" && <section className="development-note"><div><p className="eyebrow">Development status</p><h2>Synthetic data only</h2></div><p>Official seasons and real-person intake remain disabled until policy, privacy, and operational approvals are recorded.</p></section>}
    </main>
  );
}
