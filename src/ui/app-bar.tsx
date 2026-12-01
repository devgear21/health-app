import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark, Icon, type IconName } from "./icons";
import { ThemeToggle } from "./theme-toggle";

export type AppTab = "home" | "board" | "add" | "progress" | "you";

const tabs: Array<{ key: AppTab; href: string; label: string; icon: IconName }> = [
  { key: "home", href: "/dashboard", label: "Home", icon: "home" },
  { key: "board", href: "/leaderboard", label: "Standings", icon: "board" },
  { key: "add", href: "/measurements/new", label: "Log", icon: "plus" },
  { key: "progress", href: "/progress", label: "Progress", icon: "progress" },
  { key: "you", href: "/profile/settings", label: "You", icon: "user" },
];

/**
 * The top row (brand, or the screen's name) and the floating tab bar.
 * The active tab grows into a dark pill that carries its label; the others are icons only.
 * Screens below a tab pass `parent`: the top row then links one level up, and `active` names that parent's tab.
 */
export function AppBar({ active, title, parent, right }: { active?: AppTab; title?: string; parent?: { href: string; label: string }; right?: ReactNode }) {
  return <>
    <header className="app-bar">
      {parent ? <Link className="parent-link" href={parent.href}><Icon name="chevron-left" size={20} />{parent.label}</Link>
        : title ? <p className="app-title">{title}</p>
        : <Link className="brand" href="/dashboard"><BrandMark /><span>Health Leaderboard</span></Link>}
      <div className="app-bar-right"><ThemeToggle />{right}</div>
    </header>
    <nav className="tabs" aria-label="Main">
      {tabs.map(tab => <Link key={tab.key} className="tab" href={tab.href} aria-current={tab.key === active ? "page" : undefined} aria-label={tab.key === "add" ? "Log a reading" : tab.label}>
        <Icon name={tab.icon} size={22} /><span>{tab.label}</span>
      </Link>)}
    </nav>
  </>;
}
