"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { logReadingHref, markerLabels, markerOrder } from "@/domain/policies/markers";
import { Icon, type IconName } from "./icons";
import { MarkerArt, type ArtName } from "./marker-art";

export type DockTab = "home" | "board" | "add" | "progress" | "you";

const tabs: Array<{ key: Exclude<DockTab, "add">; href: string; label: string; icon: IconName }> = [
  { key: "home", href: "/dashboard", label: "Home", icon: "home" },
  { key: "board", href: "/leaderboard", label: "Standings", icon: "board" },
  { key: "progress", href: "/progress", label: "Progress", icon: "progress" },
  { key: "you", href: "/profile/settings", label: "You", icon: "user" },
];

const shortLabels: Partial<Record<ArtName, string>> = { resting_heart_rate: "Heart rate", waist_height: "Waist" };
const menu: Array<{ href: string; label: string; art?: ArtName; icon?: IconName }> = [
  ...markerOrder.map(marker => ({ href: logReadingHref(marker), label: shortLabels[marker] ?? markerLabels[marker], art: marker })),
  { href: "/measurements/new?marker=body_weight", label: "Weight", art: "body_weight" },
  { href: "/evidence-files/new", label: "Lab report", icon: "verified" },
];

/**
 * The floating dock: a frosted pill of icon tabs, and beside it a round plus that opens the log menu. While the menu
 * is open the pill blurs away, a scrim dims the screen, and the menu's tiles spring up row by row.
 */
export function Dock({ active }: { active?: DockTab }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  const rows = Math.ceil(menu.length / 4);
  return <>
    <div className={`dock-scrim${open ? " is-on" : ""}`} onClick={() => setOpen(false)} aria-hidden="true" />
    <div className={`dock-menu${open ? " is-on" : ""}`} id="log-menu" inert={!open}>
      <p className="dock-menu-title">Log a reading</p>
      <div className="dock-menu-grid">
        {menu.map((item, index) => {
          const row = Math.floor(index / 4), column = index % 4;
          return <Link key={item.href} className="dock-tile" href={item.href} onClick={() => setOpen(false)} style={{ transitionDelay: open ? `${(0.12 + (rows - 1 - row) * 0.03 + column * 0.02).toFixed(2)}s` : "0s" }}>
            <span className="dock-tile-art">{item.art ? <MarkerArt name={item.art} size={40} /> : <Icon name={item.icon ?? "plus"} size={22} />}</span>
            <span>{item.label}</span>
          </Link>;
        })}
      </div>
    </div>
    <nav className="dock" aria-label="Main">
      <div className={`tabpill${open ? " is-hidden" : ""}`}>
        {tabs.map(tab => <Link key={tab.key} className="tab" href={tab.href} aria-label={tab.label} aria-current={tab.key === active ? "page" : undefined}>
          <span className="tab-ind" aria-hidden="true" /><Icon name={tab.icon} size={22} />
        </Link>)}
      </div>
      <button type="button" className={`plus${open ? " is-open" : ""}${active === "add" ? " is-current" : ""}`} aria-label={open ? "Close the log menu" : "Log a reading"} aria-expanded={open} aria-controls="log-menu" onClick={() => setOpen(value => !value)}>
        <Icon name="plus" size={26} />
      </button>
    </nav>
  </>;
}
