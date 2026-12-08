import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { z } from "zod";

import { rosterRows, seasonPicker, type RosterRow } from "@/domain/rosters/participants-view";
import { rosterStateLabels, seasonEndedForRoster } from "@/domain/rosters/transition";
import { auth } from "@/server/auth/auth";
import { loadGroupAccess } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { activeMemberScope } from "@/server/db/active-member";
import { seasons } from "@/server/db/schema";
import { friendRelations } from "@/server/services/friends";
import { seasonRoster } from "@/server/services/season-roster";
import { AppBar } from "@/ui/app-bar";
import { Avatar } from "@/ui/avatar";
import { FriendButton } from "@/ui/friend-button";

import { RosterReply } from "./roster-reply";
import { SeasonPicker } from "./season-picker";

/**
 * One person on the roster. `friendAction` is the slot for the friend button (Add friend, Requested, Respond, Friends)
 * on everyone else's row; the viewer's own row carries their roster reply instead.
 */
function ParticipantRow({ row, seasonId, friendAction }: { row: RosterRow; seasonId: string; friendAction?: ReactNode }) {
  return <li className={`board-row participants-row${row.isViewer ? " is-viewer" : ""}`}>
    <Avatar participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} size={36} me={row.isViewer} />
    <span className="board-person"><strong>{row.isViewer ? `${row.alias} · You` : row.alias}</strong><small>{rosterStateLabels[row.state]}</small></span>
    <span className="board-end">{row.ownAction ? <RosterReply seasonId={seasonId} action={row.ownAction} /> : friendAction}</span>
  </li>;
}

export default async function SeasonParticipantsPage(props: { params: Promise<{ seasonId: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() }); if (!session) redirect("/sign-in");
  const { seasonId } = await props.params;
  if (!z.string().uuid().safeParse(seasonId).success) notFound();
  const scope = await activeMemberScope(session.user.id);
  if (!scope) return <main className="auth-shell"><section className="auth-card"><h1>Active participant profile required</h1><p className="meta">Profile unavailable</p></section></main>;

  const [seasonList, access] = await Promise.all([
    db.select({ id: seasons.id, name: seasons.name, state: seasons.state, mode: seasons.mode, startsOn: seasons.startsOn }).from(seasons).where(eq(seasons.groupId, scope.groupId)),
    loadGroupAccess(session.user.id, scope.groupId),
  ]);
  const options = seasonPicker(seasonList.map((row) => ({ ...row, startsOn: String(row.startsOn) })), { isAdmin: access.roles.includes("competition_admin") });
  const season = seasonList.find((row) => row.id === seasonId);
  // Draft seasons, and seasons of another competition, are not there for this viewer.
  if (!season || !options.some((option) => option.id === seasonId)) notFound();

  const [roster, relations] = await Promise.all([seasonRoster(season.id), friendRelations(scope.participantId)]);
  // Only other active members of the competition get a friend action; former members show only under the anonymised alias.
  const rows = rosterRows({ roster, viewerId: scope.participantId, seasonEnded: seasonEndedForRoster(season.state), friendAction: (participantId) => relations.get(participantId) ?? null });
  return <><AppBar active="board" parent={{ href: "/leaderboard", label: "Standings" }} /><main className="settings-shell participants-shell">
    <header className="page-header"><p className="lead">{scope.groupName}{season.mode === "simulation" && " · Simulation"}</p><h1>Everyone in {season.name}</h1></header>
    {options.length > 1 && <SeasonPicker seasons={options} current={season.id} />}
    {rows.length > 0
      ? <ul className="board-list participants-list">{rows.map((row) => <ParticipantRow key={row.participantId} row={row} seasonId={season.id}
        friendAction={row.friendAction && <FriendButton participantId={row.participantId} alias={row.alias} relation={row.friendAction} />} />)}</ul>
      : <section className="panel empty-state"><p>No one is on this season&apos;s roster yet.</p></section>}
  </main></>;
}
