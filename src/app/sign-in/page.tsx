import Link from "next/link";

import { GrowthStage } from "@/ui/growth-stage";
import { BrandMark } from "@/ui/icons";
import { SignInForm } from "./sign-in-form";

/** The copper marker stroke drawn under the headline's second line. */
function Brush() {
  return <svg className="brush" viewBox="0 0 153 24" preserveAspectRatio="none" aria-hidden="true"><path d="M2.57865 8.30769C25.7865 4.61538 60.1685 5.53846 94.5506 4.61538C120.337 3.69231 137.528 5.53846 151.281 6.46154L150.421 11.0769C146.124 12 146.983 13.8462 151.281 14.7692L149.562 19.3846C120.337 21.2308 85.9551 20.3077 51.573 21.2308C30.0843 22.1538 12.8933 20.3077 1.7191 19.3846L3.4382 15.6923C0.859551 13.8462 0.859551 12 3.4382 11.0769L2.57865 8.30769Z" fill="var(--brand)" /></svg>;
}

export default function SignInPage() {
  return (
    <main className="login-shell">
      <Link className="brand entr" href="/"><BrandMark /><span>Health Leaderboard</span></Link>
      <h1 className="headline entr" style={{ animationDelay: ".06s" }}>
        <span className="headline-heavy">Welcome</span>
        <span className="headline-light">back.<Brush /></span>
      </h1>
      <GrowthStage />
      <section className="entr" style={{ animationDelay: ".22s" }} aria-label="Sign in">
        <SignInForm />
      </section>
      <p className="login-foot entr" style={{ animationDelay: ".3s" }}>Accounts can only be created from a valid invitation. There is no public registration.</p>
    </main>
  );
}
