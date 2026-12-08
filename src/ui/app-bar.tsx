import { headers } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";

import { friendRequestsBadge } from "@/domain/friends/requests-badge";
import { auth } from "@/server/auth/auth";
import { incomingFriendRequestCountForUser } from "@/server/services/friends";

import { Dock, type DockTab } from "./dock";
import { BrandMark, Icon } from "./icons";
import { ThemeToggle } from "./theme-toggle";

export type AppTab = DockTab;

/** The people icon leading to the Friends page, with a badge counting incoming open friend requests. */
function FriendsLink({ incoming }: { incoming: number }) {
  const { label, badge } = friendRequestsBadge(incoming);
  return <Link className="round-button friends-link" href="/friends" aria-label={label} title={label}>
    <Icon name="people" size={22} />{badge && <span className="count friends-count" aria-hidden="true">{badge}</span>}
  </Link>;
}

/**
 * The top row and the floating dock. Tab screens show the brand on the left and pass `title`, which is drawn as the
 * screen's large page title under the row. Screens below a tab pass `parent`: the row then carries a back link, and
 * `active` names that parent's tab. An async server component (it reads the signed-in member's friend requests for the
 * people icon's badge), so client components must not render it: their server page renders it beside them.
 */
export async function AppBar({ active, title, parent, right }: { active?: AppTab; title?: string; parent?: { href: string; label: string }; right?: ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });
  const incoming = session ? await incomingFriendRequestCountForUser(session.user.id) : null;
  return <>
    <header className="app-bar">
      {parent ? <Link className="parent-link" href={parent.href}><Icon name="chevron-left" size={22} />{parent.label}</Link>
        : <Link className="brand" href="/dashboard"><BrandMark /><span>Health Leaderboard</span></Link>}
      <div className="app-bar-right"><ThemeToggle />{incoming !== null && <FriendsLink incoming={incoming} />}{right}</div>
    </header>
    {title && <p className="page-title">{title}</p>}
    <Dock active={active} />
  </>;
}
