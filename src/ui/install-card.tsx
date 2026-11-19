"use client";

import { useSyncExternalStore } from "react";

import { clearInstallPrompt, currentInstallPrompt, hideInstallCardOnThisDevice, installCardHiddenOnThisDevice, subscribeToInstallState } from "./install-state";

type Platform = "ios" | "android";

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

// The server can't know the device, so the card never renders server-side.
const visiblePlatform = (): Platform | null => installedAsApp() || installCardHiddenOnThisDevice() ? null : phonePlatform();

/** "Install the app" hint for phones and tablets. Hidden on desktop, once installed, and once dismissed on this device. */
export function InstallCard() {
  const platform = useSyncExternalStore(subscribeToInstallState, visiblePlatform, () => null);
  const installPrompt = useSyncExternalStore(subscribeToInstallState, currentInstallPrompt, () => null);
  if (!platform) return null;

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    clearInstallPrompt();
    if (outcome === "accepted") hideInstallCardOnThisDevice();
  }

  const oneTapInstall = platform === "android" && installPrompt !== null;
  return <section className="panel install-card" aria-labelledby="install-card-title">
    <div>
      <h2 id="install-card-title">Install the app</h2>
      {platform === "ios"
        ? <p>In <strong>Safari</strong>, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Opened this from WhatsApp or another app? Open it in Safari first.</p>
        : oneTapInstall
          ? <p>Add Health Leaderboard to your home screen. It opens full-screen like any other app.</p>
          : <p>Open your browser menu <strong>⋮</strong> and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>}
    </div>
    <div className="actions">
      {oneTapInstall && <button type="button" className="button primary" onClick={install}>Install</button>}
      <button type="button" className="button ghost" onClick={hideInstallCardOnThisDevice}>Hide</button>
    </div>
  </section>;
}
