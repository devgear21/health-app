"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const DISMISSED_KEY = "install-card-dismissed";

type Platform = "ios" | "android";
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

function installedAsApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function phonePlatform(): Platform | null {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return null;
}

function dismissedOnThisDevice(): boolean {
  try { return localStorage.getItem(DISMISSED_KEY) === "1"; } catch { return false; }
}

const noSubscription = () => () => {};
// Read once on the client; the server can't know the device, so the card never renders server-side.
const detectPlatform = (): Platform | null => installedAsApp() || dismissedOnThisDevice() ? null : phonePlatform();

/** "Install the app" hint for phones and tablets. Hidden on desktop, once installed, and once dismissed on this device. */
export function InstallCard() {
  const detected = useSyncExternalStore(noSubscription, detectPlatform, () => null);
  const [hidden, setHidden] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    const onInstalled = () => setHidden(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  const platform = hidden ? null : detected;
  if (!platform) return null;

  function dismiss() {
    try { localStorage.setItem(DISMISSED_KEY, "1"); } catch { /* private mode: hide for this visit only */ }
    setHidden(true);
  }

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    setInstallPrompt(null);
    if (outcome === "accepted") setHidden(true);
  }

  return <section className="panel install-card" aria-labelledby="install-card-title">
    <div>
      <h2 id="install-card-title">Install the app</h2>
      {platform === "ios"
        ? <p>Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. It opens full-screen like any other app.</p>
        : installPrompt
          ? <p>Add Health Leaderboard to your home screen. It opens full-screen like any other app.</p>
          : <p>Open your browser menu <strong>⋮</strong> and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>}
    </div>
    <div className="actions">
      {platform === "android" && installPrompt && <button type="button" className="button primary" onClick={install}>Install</button>}
      <button type="button" className="button ghost" onClick={dismiss}>Hide</button>
    </div>
  </section>;
}
