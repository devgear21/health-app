import { and, desc, eq, lt } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";

import { buildHomeMarkers, improveNext } from "@/domain/dashboard/home";
import { awardsHeldBy } from "@/domain/engagement/category-awards";
import { scoredMeasurementIds, verifiedMarkers } from "@/domain/evidence/verification";
import { displayScore, unrankedReason } from "@/domain/leaderboard/projection";
import type { MarkerKey } from "@/domain/policies/config";
import { latestConsentDecisions } from "@/domain/profiles/consent";
import { onboardingStep } from "@/domain/profiles/scoring-attributes";
import { auth } from "@/server/auth/auth";
import { categoryAwardsForRun } from "@/server/services/category-awards";
import { verifiedMeasurementIds } from "@/server/services/verification";
import { db } from "@/server/db";
import { badgeAwards, consentEvents, groups, memberships, participants, publications, scoreSnapshots, scoringConfigs, scoringProfiles, seasons } from "@/server/db/schema";

const markerKeys:MarkerKey[]=["vo2","waist_height","hba1c","blood_pressure","body_fat","sleep"];
const markerLabels:Record<MarkerKey,string>={vo2:"VO₂ max",waist_height:"Waist-to-height",hba1c:"HbA1c",blood_pressure:"Blood pressure",body_fat:"Body fat",sleep:"Sleep"};

function record(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};}
function strings(value:unknown):string[]{return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];}
function daysLeft(endsOn:string,now:Date):string{const days=Math.ceil((Date.parse(`${endsOn}T23:59:59Z`)-now.getTime())/86_400_000);return days<0?"Season ended":days===0?"Last day":`${days} day${days===1?"":"s"} left`;}

export default async function DashboardPage(){
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const [scope]=await db.select({participantId:participants.id,alias:participants.alias,hasPhoto:participants.photoStorageKey,groupId:groups.id,groupName:groups.name}).from(participants).innerJoin(groups,eq(groups.id,participants.groupId)).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).where(and(eq(participants.userId,session.user.id),eq(memberships.status,"active"),eq(participants.participationStatus,"active"))).limit(1);
  if(scope){const [events,profiles]=await Promise.all([db.select({purpose:consentEvents.purpose,decision:consentEvents.decision,occurredAt:consentEvents.occurredAt}).from(consentEvents).where(eq(consentEvents.participantId,scope.participantId)),db.select({id:scoringProfiles.id}).from(scoringProfiles).where(eq(scoringProfiles.participantId,scope.participantId)).limit(1)]);if(onboardingStep({decisions:latestConsentDecisions(events),hasScoringProfile:profiles.length>0})!=="complete")redirect("/welcome");}
  if(!scope)return <main className="auth-shell"><section className="auth-card"><p className="eyebrow">Profile unavailable</p><h1>Active participant profile required</h1></section></main>;
  const [published]=await db.select({seasonId:seasons.id,seasonName:seasons.name,endsOn:seasons.endsOn,endedAt:seasons.endedAt,runId:publications.runId,sequence:publications.sequence,publishedAt:publications.publishedAt,rules:scoringConfigs.rules}).from(seasons).innerJoin(publications,eq(publications.id,seasons.currentPublicationId)).innerJoin(scoringConfigs,eq(scoringConfigs.id,seasons.configId)).where(and(eq(seasons.groupId,scope.groupId),eq(publications.state,"published"))).orderBy(desc(publications.publishedAt)).limit(1);
  if(!published)return <main className="settings-shell dashboard-shell"><header className="settings-header"><div><Link className="wordmark" href="/">Health Leaderboard</Link><p className="eyebrow">{scope.groupName}</p><h1>Your score is not published yet</h1><p className="lede">Keep adding readings. Your score appears here after the first update.</p></div></header><div className="actions"><Link className="button primary" href="/measurements/new">Add a reading</Link><Link className="button ghost" href="/history">Your readings</Link></div></main>;
  const [snapshot,previousPublication,awards]=await Promise.all([
    db.select().from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,published.runId),eq(scoreSnapshots.participantId,scope.participantId))).limit(1).then(rows=>rows[0]),
    db.select({runId:publications.runId}).from(publications).where(and(eq(publications.seasonId,published.seasonId),lt(publications.sequence,published.sequence))).orderBy(desc(publications.sequence)).limit(1).then(rows=>rows[0]),
    db.select({id:badgeAwards.id,title:badgeAwards.title,explanation:badgeAwards.explanation}).from(badgeAwards).where(and(eq(badgeAwards.runId,published.runId),eq(badgeAwards.participantId,scope.participantId))).orderBy(badgeAwards.badgeKey,badgeAwards.marker),
  ]);
  if(!snapshot)return <main className="settings-shell dashboard-shell"><section className="panel empty-state"><h1>You are not in the latest update</h1><p>You joined after it was published. Your score appears after the next update.</p><Link className="button ghost" href="/leaderboard">See the leaderboard</Link></section></main>;
  const previousSnapshot=previousPublication?await db.select({overallRank:scoreSnapshots.overallRank}).from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,previousPublication.runId),eq(scoreSnapshots.participantId,scope.participantId))).limit(1).then(rows=>rows[0]):undefined;
  const verified=verifiedMarkers(snapshot.trace,await verifiedMeasurementIds(scoredMeasurementIds(snapshot.trace))).verified;
  const rules=record(published.rules);const healthShare=typeof rules.healthShare==="string"?rules.healthShare:"70";const improvementShare=typeof rules.improvementShare==="string"?rules.improvementShare:"30";
  const activeMarkers=markerKeys.filter(marker=>strings(rules.activeMarkers).includes(marker));
  const rows=buildHomeMarkers({trace:snapshot.trace,activeMarkers,healthShare,improvementShare});
  const next=improveNext({trace:snapshot.trace,healthShare});
  const heldAwards=awardsHeldBy(await categoryAwardsForRun(published.runId,published.rules),scope.participantId);
  const ranked=snapshot.overallRank!==null&&snapshot.overallScore!==null;
  const movement=ranked&&typeof previousSnapshot?.overallRank==="number"?previousSnapshot.overallRank-snapshot.overallRank!:null;
  return <main className="settings-shell dashboard-shell">
    <header className="dashboard-header"><div><Link className="wordmark" href="/">Health Leaderboard</Link><div className="dashboard-identity">{scope.hasPhoto?<Image src={`/api/participants/${scope.participantId}/photo`} alt="" width={64} height={64} unoptimized/>:<span aria-hidden="true">{scope.alias.slice(0,2).toUpperCase()}</span>}<div><p className="eyebrow">{published.seasonName} · {daysLeft(published.endsOn,new Date())}</p><h1>Hello, {scope.alias}</h1></div></div></div><nav className="dashboard-nav"><Link className="button ghost" href="/leaderboard">Leaderboard</Link><Link className="button ghost" href="/measurements/new">Add a reading</Link><Link className="button ghost" href="/history">History</Link><Link className="button ghost" href="/profile/settings">Settings</Link></nav></header>
    <section className="score-summary home-score"><article className="primary-score"><p className="eyebrow">Your score</p><strong>{ranked?displayScore(snapshot.overallScore!):"—"}</strong><span>{ranked?<>Rank #{snapshot.overallRank}{movement===null?"":movement===0?" · no change":` · ${movement>0?"↑":"↓"} ${Math.abs(movement)}`} since last update</>:"Not on the board yet"}</span></article><article><p>Current health</p><strong>{snapshot.healthScore===null?"—":displayScore(snapshot.healthScore)}</strong></article><article><p>Improvement</p><strong>{snapshot.improvementScore===null?"—":displayScore(snapshot.improvementScore)}</strong></article></section>
    {!ranked&&<p className="home-note">You are not on the board yet: {unrankedReason(snapshot.trace).toLowerCase()}. <Link href="/measurements/new">Add a reading</Link></p>}
    {next&&<p className="home-note improve-next">{next.kind==="missing"?<>Next: add your {markerLabels[next.marker]} readings so it counts towards your score.</>:<>Biggest opportunity: <strong>{markerLabels[next.marker]}</strong> (up to +{displayScore(next.points)} points available)</>}</p>}
    <section className="panel"><ul className="home-markers">{rows.map(row=><li key={row.marker}><Link href={`/progress#${row.marker}`}><span className="home-marker-name"><strong>{markerLabels[row.marker]}</strong>{row.counted&&<span className={`verified-tag${verified.includes(row.marker)?" is-verified":""}`}>{verified.includes(row.marker)?"✓ Verified":"Self-reported"}</span>}</span><span className="home-marker-reading">{row.reading===null?(row.counted?"—":"No reading yet"):`${row.reading}${row.unit?` ${row.unit}`:""}`}{row.change!==null&&<small>{row.baselineReading} → {row.reading} ({row.change})</small>}</span><span className="home-marker-score"><small>Score</small>{row.score===null?"—":displayScore(row.score)}</span><span className="home-marker-points">{row.contribution===null?<small>{row.counted?"—":"Not counted yet"}</small>:<>+{displayScore(row.contribution)}<small>points</small></>}</span></Link></li>)}</ul></section>
    {heldAwards.length+awards.length>0&&<section className="award-strip" aria-label="Your awards and badges">{heldAwards.map(award=><span className="category-award" key={award.key} title={published.endedAt?"Final award for the season":"You hold this award right now"}>★ {award.title}{published.endedAt?"":" (current holder)"}</span>)}{awards.map(award=><span key={award.id} title={award.explanation}>✦ {award.title}</span>)}</section>}
    <p className="safety-line">A game score from your readings, not medical advice.</p>
  </main>;
}
