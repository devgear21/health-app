import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { displayScore } from "@/domain/leaderboard/projection";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { groupStandingsHistoryIds } from "@/server/services/standings";
import { scoredMarkerFor } from "@/domain/policies/markers";
import { AppBar } from "@/ui/app-bar";
import { MarkerArt, type ArtName } from "@/ui/marker-art";
import { groups, measurements, memberships, participants, publications, scoreSnapshots, seasons } from "@/server/db/schema";

const markerLabels:Record<string,string>={vo2_max:"VO₂ max",waist_circumference:"Waist",hba1c:"HbA1c",resting_heart_rate:"Resting heart rate",body_fat:"Body fat",sleep:"Sleep",body_weight:"Body weight"};
const units:Record<string,string>={vo2_max:"ml/kg/min",waist_circumference:"cm",hba1c:"%",resting_heart_rate:"bpm",body_fat:"%",sleep:"hours",body_weight:"kg"};

function record(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};}
const artFor=(source:string):ArtName|null=>source==="body_weight"?"body_weight":scoredMarkerFor(source);
function valueLabel(payload:unknown):string{const row=record(payload);if(typeof row.value==="string")return row.value;if(typeof row.durationHours==="string")return row.durationHours;return "—";}

export default async function HistoryPage(){
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const [scope]=await db.select({participantId:participants.id,groupId:groups.id,groupName:groups.name}).from(participants).innerJoin(groups,eq(groups.id,participants.groupId)).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).where(and(eq(participants.userId,session.user.id),eq(memberships.status,"active"),eq(participants.participationStatus,"active"))).limit(1);
  if(!scope)return <main className="auth-shell"><section className="auth-card"><h1>Active participant profile required</h1><p className="meta">Profile unavailable</p></section></main>;
  const [allUpdates,readings,inHistory]=await Promise.all([
    db.select({publicationId:publications.id,seasonName:seasons.name,publishedAt:publications.publishedAt,healthScore:scoreSnapshots.healthScore,improvementScore:scoreSnapshots.improvementScore,overallScore:scoreSnapshots.overallScore,overallRank:scoreSnapshots.overallRank}).from(publications).innerJoin(seasons,eq(seasons.id,publications.seasonId)).innerJoin(scoreSnapshots,and(eq(scoreSnapshots.runId,publications.runId),eq(scoreSnapshots.participantId,scope.participantId))).where(eq(seasons.groupId,scope.groupId)).orderBy(desc(publications.publishedAt)),
    db.select({id:measurements.id,marker:measurements.marker,normalizedPayload:measurements.normalizedPayload,capturedAt:measurements.capturedAt,method:measurements.method}).from(measurements).where(eq(measurements.participantId,scope.participantId)).orderBy(desc(measurements.capturedAt)),
    groupStandingsHistoryIds(scope.groupId),
  ]);
  const updates=allUpdates.filter(row=>inHistory.has(row.publicationId));
  const score=(value:string|null)=>value===null?"—":displayScore(value);
  // Readings grouped by the month they were taken, newest first, each under a caption.
  const months=new Map<string,typeof readings>();
  for(const row of readings){const key=row.capturedAt.toLocaleDateString("en-GB",{month:"long",year:"numeric"});months.set(key,[...(months.get(key)??[]),row]);}
  return <><AppBar active="progress" parent={{href:"/progress",label:"Progress"}}/><main className="settings-shell dashboard-shell">
    <header className="page-header"><h1>History</h1><p className="meta">{scope.groupName}</p></header>
    <section aria-labelledby="updates-heading">
      <h2 className="caption" id="updates-heading">Your score updates</h2>
      {updates.length===0?<div className="panel empty-state"><strong>No updates yet</strong><p>Each published update shows here with your score and rank.</p></div>
      :<ul className="list-card update-list">{updates.map(row=><li key={row.publicationId} className="list-row">
        <span className="date-tile" aria-hidden="true"><span>{row.publishedAt.toLocaleDateString("en-GB",{weekday:"short"})}</span><b>{row.publishedAt.getDate()}</b></span>
        <span className="update-copy"><strong>{score(row.overallScore)}<small> overall</small></strong><small>{row.publishedAt.toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"})} · {row.seasonName}</small></span>
        <span className="update-end">{row.overallRank!==null&&<span className="chip plain">#{row.overallRank}</span>}<small>H {score(row.healthScore)} · I {score(row.improvementScore)}</small></span>
      </li>)}</ul>}
    </section>
    <section aria-labelledby="readings-heading">
      <div className="caption-row"><h2 className="caption" id="readings-heading">Your readings</h2><Link className="text-button" href="/measurements/new">Add a reading</Link></div>
      {readings.length===0&&<div className="panel empty-state"><strong>No readings yet</strong><p>Readings you log appear here, newest first.</p></div>}
      {[...months].map(([month,rows])=><div key={month} className="reading-month">
        <p className="caption is-sub">{month}</p>
        <ul className="list-card">{rows.map(row=>{const art=artFor(row.marker);return <li key={row.id} className="list-row reading-row">
          <span className="reading-art" aria-hidden="true">{art?<MarkerArt name={art} size={30}/>:null}</span>
          <span className="reading-copy"><strong>{markerLabels[row.marker]??row.marker.replaceAll("_"," ")}</strong><small>{row.capturedAt.toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"})}, {row.capturedAt.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})} · {row.method.replaceAll("_"," ")}</small></span>
          <span className="reading-value">{valueLabel(row.normalizedPayload)}<small> {units[row.marker]??""}</small></span>
        </li>;})}</ul>
      </div>)}
    </section>
  </main></>;
}
