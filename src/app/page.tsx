import Link from "next/link";
import { connection } from "next/server";

import { env } from "@/server/env";
import { BrandMark } from "@/ui/icons";
import { PinHero } from "@/ui/pin-hero";

export default async function Home() {
  // Rendered per request so the data-mode note follows the running deployment, not the build machine.
  await connection();
  return (
    <main className="home-shell">
      <nav><span className="brand"><BrandMark />Health Leaderboard</span><Link className="button ghost" href="/sign-in">Sign in</Link></nav>
      <section className="landing-hero">
        <div>
          <h1>Progress you can measure. <strong>Privacy you can trust.</strong></h1>
          <p className="lede">A health competition for a small group of friends: score points for being healthy and for getting healthier.</p>
          <div className="actions"><Link className="button primary" href="/sign-in">Sign in to your group</Link><a className="button ghost" href="#how-it-works">How it works</a></div>
          <p className="quiet landing-terms">Private · invitation only · research informed</p>
        </div>
        <PinHero
          left={{ value: "78.6", label: "current health", chip: "Improvement 91.2" }}
          right={{ value: "82.4", label: "overall score", chip: "4.8 up this season" }}
          caption="Illustrative example"
        />
      </section>
      <section className="landing-points" id="how-it-works" aria-labelledby="principles-heading">
        <h2 id="principles-heading">Competition without oversharing</h2>
        <article><h3>Fair for everyone</h3><p>Everyone is scored by the same rules, and unusually big jumps get a second look.</p></article>
        <article><h3>You choose visibility</h3><p>Friends see only what you choose: your score, your marker scores, or your readings too.</p></article>
        <article><h3>No public signup</h3><p>Every account begins with a bound, expiring invitation from a group administrator.</p></article>
      </section>
      {env.APP_DATA_MODE === "synthetic" && <section className="development-note field field-ink"><h2>Synthetic data only</h2><p>Official seasons and real-person intake remain disabled until policy, privacy, and operational approvals are recorded.</p></section>}
    </main>
  );
}
