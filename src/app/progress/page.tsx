import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { buildMarkerGraphs, buildProgressBlocks, buildScoreGraph, parseGraphRange } from "@/domain/dashboard/progress";
import { scoredMeasurementIds, verifiedMarkers } from "@/domain/evidence/verification";
import type { MarkerKey } from "@/domain/policies/config";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { groups, memberships, participants, publications, scoreSnapshots, scoringConfigs, seasons } from "@/server/db/schema";
import { participantGraphData } from "@/server/services/progress-graphs";
import { verifiedMeasurementIds } from "@/server/services/verification";

import { AppBar } from "@/ui/app-bar";
import { Icon } from "@/ui/icons";
import { MarkerGraphs, RangeSelector, ScoreGraphCard } from "@/ui/line-graph";

import { ProgressBlocks } from "./progress-blocks";

const markerKeys:MarkerKey[]=["vo2","waist_height","hba1c","resting_heart_rate","body_fat","sleep"];

export default async function ProgressPage(props:{searchParams:Promise<{range?:string}>}){
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const range=parseGraphRange((await props.searchParams).range);
  const [scope]=await db.select({participantId:participants.id,groupId:groups.id}).from(participants).innerJoin(groups,eq(groups.id,participants.groupId)).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).where(and(eq(participants.userId,session.user.id),eq(memberships.status,"active"),eq(participants.participationStatus,"active"))).limit(1);
  if(!scope)return <main className="auth-shell"><section className="auth-card"><h1>Active participant profile required</h1><p className="meta">Profile unavailable</p></section></main>;
  const [published]=await db.select({seasonName:seasons.name,runId:publications.runId,publishedAt:publications.publishedAt,rules:scoringConfigs.rules}).from(seasons).innerJoin(publications,eq(publications.id,seasons.currentPublicationId)).innerJoin(scoringConfigs,eq(scoringConfigs.id,seasons.configId)).where(and(eq(seasons.groupId,scope.groupId),eq(publications.state,"published"))).orderBy(desc(publications.publishedAt)).limit(1);
  const snapshot=published?await db.select({trace:scoreSnapshots.trace}).from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,published.runId),eq(scoreSnapshots.participantId,scope.participantId))).limit(1).then(rows=>rows[0]):undefined;
  const header=<header className="page-header page-header-row"><div><h1>Your progress</h1>{published&&<p className="meta">{published.seasonName} · updated {published.publishedAt.toLocaleDateString()}</p>}</div><Link className="button ghost" href="/history"><Icon name="history" size={18}/>History</Link></header>;
  if(!published||!snapshot)return <><AppBar active="progress"/><main className="settings-shell dashboard-shell">{header}<section className="panel empty-state"><p>Your progress appears here after your first update.</p></section></main></>;
  const rules=published.rules&&typeof published.rules==="object"&&!Array.isArray(published.rules)?published.rules as {activeMarkers?:unknown}:{};
  const activeMarkers=markerKeys.filter(marker=>Array.isArray(rules.activeMarkers)&&rules.activeMarkers.includes(marker));
  const [verifiedIds,graphData]=await Promise.all([verifiedMeasurementIds(scoredMeasurementIds(snapshot.trace)),participantGraphData(scope.groupId,scope.participantId)]);
  const verified=verifiedMarkers(snapshot.trace,verifiedIds).verified;
  const now=new Date();
  return <><AppBar active="progress"/><main className="settings-shell dashboard-shell">{header}
    <section className="progress-graphs" aria-label="Graphs">
      <RangeSelector current={range} href="/progress"/>
      <ScoreGraphCard graph={buildScoreGraph({updates:graphData.updates,range,now})}/>
      <MarkerGraphs own graphs={buildMarkerGraphs({readings:graphData.readings,trace:snapshot.trace,activeMarkers,range,now})}/>
    </section>
    <ProgressBlocks blocks={buildProgressBlocks({trace:snapshot.trace,activeMarkers})} verified={verified}/>
  </main></>;
}
