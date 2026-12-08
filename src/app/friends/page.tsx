import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import type { FriendRelation } from "@/domain/friends/decision";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { groups, memberships, participants } from "@/server/db/schema";
import { friendsOf, incomingFriendRequests, sentFriendRequests } from "@/server/services/friends";
import { AppBar } from "@/ui/app-bar";
import { Avatar } from "@/ui/avatar";
import { FriendButton } from "@/ui/friend-button";

type Person = { participantId: string; alias: string; hasPhoto: boolean };

/** One person: photo and alias linking to their peer profile, with the friend action for them. */
function PersonRow({ person, note, relation }: { person: Person; note: string; relation: FriendRelation }) {
  return <li className="board-row participants-row">
    <Avatar participantId={person.participantId} alias={person.alias} hasPhoto={person.hasPhoto} size={36} />
    <span className="board-person"><strong><Link href={`/participants/${person.participantId}`}>{person.alias}</Link></strong><small>{note}</small></span>
    <span className="board-end"><FriendButton participantId={person.participantId} alias={person.alias} relation={relation} allowUnfriend={relation === "friends"} /></span>
  </li>;
}

function since(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function PeopleList({ label, children, empty }: { label: string; children: ReactNode[]; empty: string }) {
  return children.length > 0
    ? <ul className="board-list participants-list" aria-label={label}>{children}</ul>
    : <section className="panel empty-state"><p>{empty}</p></section>;
}

/** The participant's friends, and the friend requests they have received and sent (`?tab=requests`). */
export default async function FriendsPage(props: { searchParams: Promise<{ tab?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() }); if (!session) redirect("/sign-in");
  const { tab: requestedTab } = await props.searchParams;
  const [scope] = await db.select({ groupName: groups.name, participantId: participants.id }).from(participants)
    .innerJoin(groups, eq(groups.id, participants.groupId))
    .innerJoin(memberships, and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId)))
    .where(and(eq(participants.userId, session.user.id), eq(memberships.status, "active"), eq(participants.participationStatus, "active"))).limit(1);
  if (!scope) return <main className="auth-shell"><section className="auth-card"><h1>Active participant profile required</h1><p className="meta">Profile unavailable</p></section></main>;

  const [friends, incoming, sent] = await Promise.all([friendsOf(scope.participantId), incomingFriendRequests(scope.participantId), sentFriendRequests(scope.participantId)]);
  const tab = requestedTab === "requests" ? "requests" : "friends";
  return <><AppBar active="you" parent={{ href: "/dashboard", label: "Home" }} /><main className="settings-shell participants-shell">
    <header className="page-header"><p className="lead">{scope.groupName}</p><h1>Friends</h1></header>
    <nav className="segmented" aria-label="Friends and requests">
      <Link href="/friends" aria-current={tab === "friends" ? "true" : undefined} scroll={false}>Friends</Link>
      <Link href="/friends?tab=requests" aria-current={tab === "requests" ? "true" : undefined} scroll={false}>Requests{incoming.length > 0 && ` (${incoming.length})`}</Link>
    </nav>
    {tab === "friends"
      ? <PeopleList label="Your friends" empty="No friends yet. Send a request from a season's participants or a peer profile.">
        {friends.map((friend) => <PersonRow key={friend.participantId} person={friend} note={`Friends since ${since(friend.since)}`} relation="friends" />)}
      </PeopleList>
      : <>
        <h2 className="section-title">Received</h2>
        <PeopleList label="Friend requests you received" empty="No one is waiting on your answer.">
          {incoming.map((request) => <PersonRow key={request.requestId} person={request} note={`Sent ${since(request.sentAt)}`} relation="respond" />)}
        </PeopleList>
        <h2 className="section-title">Sent</h2>
        <PeopleList label="Friend requests you sent" empty="You have no requests waiting on someone else.">
          {sent.map((request) => <PersonRow key={request.requestId} person={request} note={`Sent ${since(request.sentAt)}`} relation="requested" />)}
        </PeopleList>
      </>}
  </main></>;
}
