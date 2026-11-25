import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { displayScore } from "@/domain/leaderboard/projection";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { groupStandingsHistoryIds } from "@/server/services/standings";
import { AppBar } from "@/ui/app-bar";
import { groups, measurements, memberships, participants, publications, scoreSnapshots, seasons } from "@/server/db/schema";

const markerLabels:Record<string,string>={vo2_max:"VO₂ max",waist_circumference:"Waist",hba1c:"HbA1c",resting_heart_rate:"Resting heart rate",body_fat:"Body fat",sleep:"Sleep",body_weight:"Body weight"};
const units:Record<string,string>={vo2_max:"ml/kg/min",waist_circumference:"cm",hba1c:"%",resting_heart_rate:"bpm",body_fat:"%",sleep:"hours",body_weight:"kg"};

function record(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};}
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
  return <><AppBar active="progress"/><main className="settings-shell dashboard-shell">
    <header className="page-header page-header-row"><div><h1>History</h1><p className="meta">{scope.groupName}</p></div><Link className="button ghost" href="/progress">Your progress</Link></header>
    <div className="history-grid">
      <section className="panel"><div className="section-heading"><h2>Your updates</h2></div><div className="table-wrap"><table><thead><tr><th>Date</th><th>Season</th><th>Your score</th><th>Rank</th><th>Health</th><th>Improvement</th></tr></thead><tbody>{updates.map(row=><tr key={row.publicationId}><td>{row.publishedAt.toLocaleDateString()}</td><td>{row.seasonName}</td><td>{score(row.overallScore)}</td><td>{row.overallRank??"—"}</td><td>{score(row.healthScore)}</td><td>{score(row.improvementScore)}</td></tr>)}</tbody></table>{updates.length===0&&<p className="empty-state">No updates yet.</p>}</div></section>
      <section className="panel"><div className="section-heading"><h2>Your readings</h2><Link className="text-button" href="/measurements/new">Add</Link></div><div className="measurement-history">{readings.map(row=><div key={row.id}><span><strong>{markerLabels[row.marker]??row.marker.replaceAll("_"," ")}</strong><small>{row.capturedAt.toLocaleString()} · {row.method}</small></span><span>{valueLabel(row.normalizedPayload)} {units[row.marker]??""}</span></div>)}{readings.length===0&&<p className="empty-state">No readings yet.</p>}</div></section>
    </div>
  </main></>;
}
