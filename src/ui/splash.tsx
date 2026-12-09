const NAME = "Health Leaderboard";

/**
 * Runs in <head> before first paint. The splash plays once per browser session; a later full page load, or a device
 * that asks for reduced motion, skips it. Kept as a string because it must run before React loads.
 */
export const splashBootScript = `try{var d=document.documentElement;if(sessionStorage.getItem("splash")||matchMedia("(prefers-reduced-motion: reduce)").matches)d.dataset.splash="done";else sessionStorage.setItem("splash","1")}catch(e){document.documentElement.dataset.splash="done"}`;

/** The product mark: two arcs (the ink colour) under three copper rays. The rays drop in on the splash. */
function SplashMark({ still = false }: { still?: boolean }) {
  return <svg className="splash-mark" viewBox="0 0 24 24" fill="none" strokeLinecap="round" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="2"><path d="M3.5 19.5a8.5 8.5 0 0 1 17 0" /><path d="M7.4 19.5a4.6 4.6 0 0 1 9.2 0" /></g>
    <g className={still ? undefined : "splash-rays"} stroke="#e39a5b" strokeWidth="2.4"><path d="M12 3.5v4.2" /><path d="m5.4 6.2 2.3 3" /><path d="m18.6 6.2-2.3 3" /></g>
  </svg>;
}

/**
 * The opening animation, all in CSS (see "Splash" in globals.css): a copper dot pulses on graphite, the name's letters
 * fly in alternately from above and below, the mark's rays drop in, then a circle floods the screen and an ink copy of
 * the wordmark is revealed before the whole layer fades away to the page underneath.
 */
export function Splash() {
  let letter = 0;
  const letters = [...NAME].map((char, index) => {
    if (char === " ") return <span key={index} className="splash-space"> </span>;
    const delay = (0.82 + letter * 0.045).toFixed(3);
    const direction = letter++ % 2 === 0 ? "up" : "dn";
    return <span key={index} className={`splash-l ${direction}`} style={{ animationDelay: `${delay}s` }}>{char}</span>;
  });
  return <div className="splash" aria-hidden="true">
    <div className="splash-dot" />
    <div className="splash-flood" />
    <div className="splash-wm"><SplashMark /><span className="splash-name">{letters}</span></div>
    <div className="splash-ink"><div className="splash-wm"><SplashMark still /><span className="splash-name">{letters}</span></div></div>
  </div>;
}
