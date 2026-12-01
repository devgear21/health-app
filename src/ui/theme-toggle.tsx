"use client";

import { useEffect, useSyncExternalStore } from "react";

import { Icon } from "./icons";

export type Theme = "light" | "dark";

const storageKey = "theme";
const browserColour: Record<Theme, string> = { light: "#f6f2ec", dark: "#0c0b0a" };

/**
 * Runs in <head> before first paint: applies the saved choice, else the device setting, so a page never flashes the
 * wrong theme. Kept as a string because it must run before React loads.
 */
export const themeBootScript = `try{var t=localStorage.getItem("${storageKey}");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="dark"}`;

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  // Safari and Chrome tint their toolbars from theme-color; point every variant at the chosen theme.
  document.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.setAttribute("content", browserColour[theme]));
  window.dispatchEvent(new Event("themechange"));
}

const readTheme = (): Theme => document.documentElement.dataset.theme === "light" ? "light" : "dark";

/** The theme lives on <html data-theme>; every toggle subscribes to it, and to the device and other tabs. */
function subscribe(onChange: () => void) {
  const query = matchMedia("(prefers-color-scheme: light)");
  // Keep following the device while no choice has been saved.
  const followDevice = (event: MediaQueryListEvent) => { if (!localStorage.getItem(storageKey)) applyTheme(event.matches ? "light" : "dark"); };
  const followOtherTab = (event: StorageEvent) => { if (event.key === storageKey && (event.newValue === "light" || event.newValue === "dark")) applyTheme(event.newValue); };
  query.addEventListener("change", followDevice);
  window.addEventListener("storage", followOtherTab);
  window.addEventListener("themechange", onChange);
  return () => { query.removeEventListener("change", followDevice); window.removeEventListener("storage", followOtherTab); window.removeEventListener("themechange", onChange); };
}

/** Sun/moon button that flips between light and dark. Until someone picks, the app follows the device setting. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  // null on the server: the icon appears once the browser knows the theme, so hydration never mismatches.
  const theme = useSyncExternalStore(subscribe, readTheme, () => null);
  useEffect(() => { applyTheme(readTheme()); }, []); // align theme-color metas with the boot script's choice

  const next: Theme = theme === "light" ? "dark" : "light";
  return <button type="button" className={`round-button theme-toggle ${className}`.trim()} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}
    onClick={() => {
      try { localStorage.setItem(storageKey, next); } catch { /* private mode: the choice lasts this page only */ }
      applyTheme(next);
    }}>
    {theme && <Icon name={theme === "light" ? "moon" : "sun"} size={18} />}
  </button>;
}
