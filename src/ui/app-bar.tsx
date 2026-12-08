import Link from "next/link";
import type { ReactNode } from "react";

import { Dock, type DockTab } from "./dock";
import { BrandMark, Icon } from "./icons";
import { ThemeToggle } from "./theme-toggle";

export type AppTab = DockTab;

/**
 * The top row and the floating dock. Tab screens show the brand on the left and pass `title`, which is drawn as the
 * screen's large page title under the row. Screens below a tab pass `parent`: the row then carries a back link, and
 * `active` names that parent's tab.
 */
export function AppBar({ active, title, parent, right }: { active?: AppTab; title?: string; parent?: { href: string; label: string }; right?: ReactNode }) {
  return <>
    <header className="app-bar">
      {parent ? <Link className="parent-link" href={parent.href}><Icon name="chevron-left" size={22} />{parent.label}</Link>
        : <Link className="brand" href="/dashboard"><BrandMark /><span>Health Leaderboard</span></Link>}
      <div className="app-bar-right"><ThemeToggle />{right}</div>
    </header>
    {title && <p className="page-title">{title}</p>}
    <Dock active={active} />
  </>;
}
