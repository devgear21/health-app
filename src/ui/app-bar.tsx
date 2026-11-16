import Link from "next/link";

import { BrandMark, Icon, type IconName } from "./icons";

export type AppTab = "home" | "board" | "add" | "progress" | "you";

const tabs: Array<{ key: AppTab; href: string; label: string; icon: IconName }> = [
  { key: "home", href: "/dashboard", label: "Home", icon: "home" },
  { key: "board", href: "/leaderboard", label: "Board", icon: "board" },
  { key: "add", href: "/measurements/new", label: "Add", icon: "plus" },
  { key: "progress", href: "/progress", label: "Progress", icon: "progress" },
  { key: "you", href: "/profile/settings", label: "You", icon: "user" },
];

/** Brand plus the five destinations. A floating tab bar on phones, an inline bar on wider screens. */
export function AppBar({ active }: { active?: AppTab }) {
  return <header className="app-bar">
    <Link className="brand" href="/dashboard"><BrandMark /><span>Health Leaderboard</span></Link>
    <nav className="tabs" aria-label="Main">
      {tabs.map(tab => <Link key={tab.key} className={`tab${tab.key === "add" ? " tab-add" : ""}`} href={tab.href} aria-current={tab.key === active ? "page" : undefined} aria-label={tab.key === "add" ? "Add a reading" : undefined}>
        <Icon name={tab.icon} size={22} /><span>{tab.label}</span>
      </Link>)}
    </nav>
  </header>;
}
