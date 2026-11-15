import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { buildProgressBlocks } from "@/domain/dashboard/progress";
import { scoredMeasurementIds, verifiedMarkers } from "@/domain/evidence/verification";
import type { MarkerKey } from "@/domain/policies/config";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { groups, memberships, participants, publications, scoreSnapshots, scoringConfigs, seasons } from "@/server/db/schema";
import { verifiedMeasurementIds } from "@/server/services/verification";

import { ProgressBlocks } from "./progress-blocks";

const markerKeys:MarkerKey[]=["vo2","waist_height","hba1c","blood_pressure","body_fat","sleep"];

export default async function ProgressPage(){
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const [scope]=await db.select({participantId:participants.id,groupId:groups.id}).from(participants).innerJoin(groups,eq(groups.id,participants.groupId)).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).where(and(eq(participants.userId,session.user.id),eq(memberships.status,"active"),eq(participants.participationStatus,"active"))).limit(1);
  if(!scope)return <main className="auth-shell"><section className="auth-card"><p className="eyebrow">Profile unavailable</p><h1>Active participant profile required</h1></section></main>;
  const [published]=await db.select({seasonName:seasons.name,runId:publications.runId,publishedAt:publications.publishedAt,rules:scoringConfigs.rules}).from(seasons).innerJoin(publications,eq(publications.id,seasons.currentPublicationId)).innerJoin(scoringConfigs,eq(scoringConfigs.id,seasons.configId)).where(and(eq(seasons.groupId,scope.groupId),eq(publications.state,"published"))).orderBy(desc(publications.publishedAt)).limit(1);
  const snapshot=published?await db.select({trace:scoreSnapshots.trace}).from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,published.runId),eq(scoreSnapshots.participantId,scope.participantId))).limit(1).then(rows=>rows[0]):undefined;
  const header=<header className="settings-header"><div><Link className="wordmark" href="/">Health Leaderboard</Link><p className="eyebrow">{published?`${published.seasonName} · updated ${published.publishedAt.toLocaleDateString()}`:"Progress"}</p><h1>Your progress</h1></div><nav className="dashboard-nav"><Link className="button ghost" href="/dashboard">My score</Link><Link className="button ghost" href="/history">History</Link></nav></header>;
  if(!published||!snapshot)return <main className="settings-shell dashboard-shell">{header}<section className="panel empty-state"><p>Your progress appears here after your first update.</p></section></main>;
  const rules=published.rules&&typeof published.rules==="object"&&!Array.isArray(published.rules)?published.rules as {activeMarkers?:unknown}:{};
  const activeMarkers=markerKeys.filter(marker=>Array.isArray(rules.activeMarkers)&&rules.activeMarkers.includes(marker));
  const verified=verifiedMarkers(snapshot.trace,await verifiedMeasurementIds(scoredMeasurementIds(snapshot.trace))).verified;
  return <main className="settings-shell dashboard-shell">{header}<ProgressBlocks blocks={buildProgressBlocks({trace:snapshot.trace,activeMarkers})} verified={verified}/></main>;
}
