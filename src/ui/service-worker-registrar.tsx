"use client";

import { useEffect } from "react";

// Loaded on every page so the Android install prompt is caught whenever Chrome fires it.
import "./install-state";

// Registers the offline-fallback service worker. Production only, so `next dev` never runs a stale worker.
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Not installable without it, but the app still works; nothing to tell the user.
    });
  }, []);
  return null;
}
