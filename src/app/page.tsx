import Link from "next/link";
import { connection } from "next/server";

import { env } from "@/server/env";
import { BrandMark, Icon } from "@/ui/icons";
import { landingFaces, portraitUri } from "@/ui/portrait";
import { ThemeToggle } from "@/ui/theme-toggle";

const faceSizes = [56, 76, 116, 76, 56];

export default async function Home() {
  // Rendered per request so the data-mode note follows the running deployment, not the build machine.
  await connection();
  return (
    <main className="landing-shell">
      <nav aria-label="Health Leaderboard"><span className="brand"><BrandMark />Health Leaderboard</span><ThemeToggle /></nav>
      <section className="landing-hero" aria-labelledby="landing-title">
        <p className="lead">A health league for friends</p>
        <h1 id="landing-title"><span className="landing-heavy">Progress you can measure.</span> <span className="landing-light">Privacy you can trust.</span></h1>
        <p className="lede">Score points for being healthy and for getting healthier. Compete in seasons with your group.</p>
      </section>
      <div className="landing-faces" role="img" aria-label="Illustration of a group of friends">
        <span className="glow" aria-hidden="true" /><span className="glow is-pink" aria-hidden="true" />
        {landingFaces.map((face, index) => (
          // eslint-disable-next-line @next/next/no-img-element -- an inline SVG data URI; nothing for the image optimiser to do
          <img key={index} className="face" src={portraitUri(face)} alt="" width={faceSizes[index]} height={faceSizes[index]} style={{ zIndex: index === 2 ? 3 : index === 1 || index === 3 ? 2 : 1 }} />
        ))}
      </div>
      {env.APP_DATA_MODE === "synthetic" && <section className="development-note"><h2>Synthetic data only</h2><p>Official seasons and real-person intake remain disabled until policy, privacy, and operational approvals are recorded.</p></section>}
      <ul className="landing-points" aria-label="How it works">
        <li><span aria-hidden="true"><Icon name="scale" /></span><div><h2>Fair for everyone</h2><p>Same rules for all, scored against targets for your age and sex.</p></div></li>
        <li><span aria-hidden="true"><Icon name="eye" /></span><div><h2>You choose what friends see</h2><p>Your score only, your marker points, or your readings too.</p></div></li>
        <li><span aria-hidden="true"><Icon name="mail" /></span><div><h2>Invite only</h2><p>Every account starts with an invitation from your group.</p></div></li>
      </ul>
      <div className="landing-actions">
        <Link className="button primary large" href="/sign-in">Sign in to your group <Icon name="arrow-right" size={18} /></Link>
        <p className="quiet" style={{ textAlign: "center", margin: ".5rem 0 0" }}>Got an invitation? Open the link in your email to join.</p>
      </div>
    </main>
  );
}
