import { and, desc, eq, lt } from "drizzle-orm";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { ProgressBlocks } from "@/app/progress/progress-blocks";
import { buildProgressBlocks } from "@/domain/dashboard/progress";
import { awardsHeldBy } from "@/domain/engagement/category-awards";
import { scoredMeasurementIds, verifiedMarkers } from "@/domain/evidence/verification";
import { displayScore } from "@/domain/leaderboard/projection";
import type { MarkerKey } from "@/domain/policies/config";
import { projectPeerProfile } from "@/domain/profiles/privacy";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { categoryAwardsForRun } from "@/server/services/category-awards";
import { verifiedMeasurementIds } from "@/server/services/verification";
import { badgeAwards, memberships, participants, publications, scoreSnapshots, scoringConfigs, seasons } from "@/server/db/schema";

const markerKeys:MarkerKey[]=["vo2","waist_height","hba1c","blood_pressure","body_fat","sleep"];
const markerLabels:Record<MarkerKey,string>={vo2:"VO₂ max",waist_height:"Waist-to-height",hba1c:"HbA1c",blood_pressure:"Blood pressure",body_fat:"Body fat",sleep:"Sleep"};

function record(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};}

export default async function ParticipantProfilePage(props:{params:Promise<{participantId:string}>}){
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const {participantId}=await props.params;if(!z.string().uuid().safeParse(participantId).success)notFound();
  const [viewer]=await db.select({groupId:memberships.groupId,participantId:participants.id}).from(memberships).leftJoin(participants,and(eq(participants.groupId,memberships.groupId),eq(participants.userId,memberships.userId))).where(and(eq(memberships.userId,session.user.id),eq(memberships.status,"active"))).limit(1);
  if(!viewer)redirect("/profile/settings");
  // Only people in the viewer's own competition, so a profile id from elsewhere looks exactly like one that does not exist.
  const [person]=await db.select({id:participants.id,alias:participants.alias,privacyPreset:participants.privacyPreset,photoStorageKey:participants.photoStorageKey}).from(participants).where(and(eq(participants.id,participantId),eq(participants.groupId,viewer.groupId),eq(participants.participationStatus,"active"))).limit(1);
  if(!person)notFound();
  const [published]=await db.select({seasonId:seasons.id,seasonName:seasons.name,runId:publications.runId,sequence:publications.sequence,rules:scoringConfigs.rules}).from(seasons).innerJoin(publications,eq(publications.id,seasons.currentPublicationId)).innerJoin(scoringConfigs,eq(scoringConfigs.id,seasons.configId)).where(and(eq(seasons.groupId,viewer.groupId),eq(publications.state,"published"))).orderBy(desc(publications.publishedAt)).limit(1);
  const [snapshot,previous,awards]=published?await Promise.all([
    db.select().from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,published.runId),eq(scoreSnapshots.participantId,person.id))).limit(1).then(rows=>rows[0]),
    db.select({overallRank:scoreSnapshots.overallRank}).from(publications).innerJoin(scoreSnapshots,and(eq(scoreSnapshots.runId,publications.runId),eq(scoreSnapshots.participantId,person.id))).where(and(eq(publications.seasonId,published.seasonId),lt(publications.sequence,published.sequence))).orderBy(desc(publications.sequence)).limit(1).then(rows=>rows[0]),
    db.select({title:badgeAwards.title,marker:badgeAwards.marker}).from(badgeAwards).where(and(eq(badgeAwards.runId,published.runId),eq(badgeAwards.participantId,person.id))).orderBy(badgeAwards.badgeKey,badgeAwards.marker),
  ]):[undefined,undefined,[]];
  const ranked=snapshot&&snapshot.overallScore!==null&&snapshot.healthScore!==null&&snapshot.improvementScore!==null&&snapshot.overallRank!==null&&snapshot.healthRank!==null&&snapshot.improvementRank!==null;
  const traceMarkers=record(record(snapshot?.trace).markers);
  const rules=record(published?.rules);
  const activeMarkers=markerKeys.filter(marker=>Array.isArray(rules.activeMarkers)&&rules.activeMarkers.includes(marker));
  const profile=projectPeerProfile({
    alias:person.alias,hasPhoto:Boolean(person.photoStorageKey),
    scores:ranked?{overall:snapshot.overallScore!,health:snapshot.healthScore!,improvement:snapshot.improvementScore!}:null,
    ranks:ranked?{overall:snapshot.overallRank!,health:snapshot.healthRank!,improvement:snapshot.improvementRank!}:null,
    movement:ranked&&typeof previous?.overallRank==="number"?previous.overallRank-snapshot.overallRank!:null,
    recognitions:[...(published?awardsHeldBy(await categoryAwardsForRun(published.runId,published.rules),person.id).map(award=>({title:award.title,marker:null})):[]),...awards.map(award=>({title:award.title,marker:award.marker==="overall"?null:award.marker as MarkerKey}))],
    markerScores:Object.fromEntries(markerKeys.flatMap(marker=>{const score=record(traceMarkers[marker]).currentScore;return typeof score==="string"?[[marker,score]]:[];})),
    progress:snapshot?buildProgressBlocks({trace:snapshot.trace,activeMarkers}):[],
  },person.privacyPreset);
  const verified=profile.progress&&snapshot?verifiedMarkers(snapshot.trace,await verifiedMeasurementIds(scoredMeasurementIds(snapshot.trace))).verified:[];
  const isViewer=person.id===viewer.participantId;
  return <main className="settings-shell dashboard-shell">
    <header className="dashboard-header"><div><Link className="wordmark" href="/">Health Leaderboard</Link><div className="dashboard-identity">{profile.hasPhoto?<Image src={`/api/participants/${person.id}/photo`} alt="" width={64} height={64} unoptimized/>:<span aria-hidden="true">{profile.alias.slice(0,2).toUpperCase()}</span>}<div><p className="eyebrow">{published?.seasonName??"No season published yet"}</p><h1>{profile.alias}</h1></div></div>{isViewer&&<p className="lede">This is how other participants see you. <Link href="/profile/settings">Change what they see</Link></p>}</div><nav className="dashboard-nav"><Link className="button ghost" href="/leaderboard">Leaderboard</Link><Link className="button ghost" href="/dashboard">My score</Link></nav></header>
    <section className="score-summary home-score"><article className="primary-score"><p className="eyebrow">Score</p><strong>{profile.scores?displayScore(profile.scores.overall):"—"}</strong><span>{profile.ranks?<>Rank #{profile.ranks.overall}{profile.movement===null?"":profile.movement===0?" · no change":` · ${profile.movement>0?"↑":"↓"} ${Math.abs(profile.movement)}`} since last update</>:"Not on the board yet"}</span></article><article><p>Current health{profile.ranks&&` · #${profile.ranks.health}`}</p><strong>{profile.scores?displayScore(profile.scores.health):"—"}</strong></article><article><p>Improvement{profile.ranks&&` · #${profile.ranks.improvement}`}</p><strong>{profile.scores?displayScore(profile.scores.improvement):"—"}</strong></article></section>
    {profile.recognitions.length>0&&<section className="award-strip" aria-label="Awards and badges">{profile.recognitions.map(recognition=><span key={`${recognition.title}-${recognition.marker}`}>✦ {recognition.title}</span>)}</section>}
    {profile.markerScores&&!profile.progress&&<section className="panel"><div className="section-heading"><h2>Marker scores</h2></div><div className="marker-chips peer-marker-scores">{activeMarkers.map(marker=><span key={marker}>{markerLabels[marker]} {profile.markerScores?.[marker]?displayScore(profile.markerScores[marker]!):"—"}</span>)}</div></section>}
    {profile.progress&&<ProgressBlocks blocks={profile.progress} verified={verified}/>}
    {!profile.markerScores&&<p className="home-note">{profile.alias} shares their score and rank only.</p>}
  </main>;
}
