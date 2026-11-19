"use client";

// Browser-side install state, shared by the root layout and the dashboard's install card.
// Listeners attach as soon as this module loads (it's imported from the root layout), because
// Chrome fires `beforeinstallprompt` once per page load, often before the dashboard has hydrated
// or on the sign-in page before a client-side jump to /dashboard.

export type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const HIDE_CARD_KEY = "install-card-hidden";
let installPrompt: InstallPromptEvent | null = null;
const subscribers = new Set<() => void>();
const notify = () => { for (const subscriber of subscribers) subscriber(); };

/** Remembered on this device only: set when the card is dismissed or the app is installed. */
export function hideInstallCardOnThisDevice(): void {
  try { localStorage.setItem(HIDE_CARD_KEY, "1"); } catch { /* private mode: hidden for this visit only */ }
  notify();
}

export function installCardHiddenOnThisDevice(): boolean {
  try { return localStorage.getItem(HIDE_CARD_KEY) === "1"; } catch { return false; }
}

export function subscribeToInstallState(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => { subscribers.delete(subscriber); };
}

export const currentInstallPrompt = (): InstallPromptEvent | null => installPrompt;

export function clearInstallPrompt(): void {
  installPrompt = null;
  notify();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    hideInstallCardOnThisDevice();
  });
}
