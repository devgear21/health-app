import { and, desc, eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";

import { buildHomeMarkers, expiringSoon, improveNext } from "@/domain/dashboard/home";
import { weeklyStreak } from "@/domain/engagement/badges";
import { awardsHeldBy } from "@/domain/engagement/category-awards";
import { scoredMeasurementIds, verifiedMarkers } from "@/domain/evidence/verification";
import { comparisonPublication, displayScore, lastUpdated, unrankedReason } from "@/domain/leaderboard/projection";
import type { MarkerKey } from "@/domain/policies/config";
import { latestConsentDecisions } from "@/domain/profiles/consent";
import { onboardingStep } from "@/domain/profiles/scoring-attributes";
import { standingsAreFinal } from "@/domain/scheduling/standings";
import { auth } from "@/server/auth/auth";
import { categoryAwardsForRun } from "@/server/services/category-awards";
import { seasonStartFor } from "@/server/services/season-start";
import { verifiedMeasurementIds } from "@/server/services/verification";
import { db } from "@/server/db";
import { badgeAwards, consentEvents, groups, measurements, memberships, calculationRuns, participants, publications, scoreSnapshots, scoringConfigs, scoringProfiles, seasons } from "@/server/db/schema";
import { AppBar } from "@/ui/app-bar";
import { InstallCard } from "@/ui/install-card";
import { ExpiryNotices } from "@/ui/expiry-notices";
import { openNotices } from "@/server/services/notices";
import { Icon } from "@/ui/icons";
import { LineArt } from "@/ui/line-art";
import { markerStyle } from "@/ui/marker-style";
import { PinHero } from "@/ui/pin-hero";
import { SeasonStarting } from "@/ui/season-start";

const markerKeys:MarkerKey[]=["vo2","waist_height","hba1c","resting_heart_rate","body_fat","sleep"];
const markerLabels:Record<MarkerKey,string>={vo2:"VO₂ max",waist_height:"Waist-to-height",hba1c:"HbA1c",resting_heart_rate:"Resting heart rate",body_fat:"Body fat",sleep:"Sleep"};

function record(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};}
function strings(value:unknown):string[]{return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];}
function daysLeft(endsOn:string,now:Date):string{const days=Math.ceil((Date.parse(`${endsOn}T23:59:59Z`)-now.getTime())/86_400_000);return days<0?"Season ended":days===0?"Last day":`${days} day${days===1?"":"s"} left`;}
function streakText(weeks:number):string{return weeks===0?"No weekly streak yet: add a reading this week to start one.":`Weekly streak: ${weeks} week${weeks===1?"":"s"} in a row with a reading.`;}
function longDay(day:string):string{return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"});}
function safeZone(timeZone:string):string{try{new Intl.DateTimeFormat("en-GB",{timeZone});return timeZone;}catch{return "UTC";}}
function shortDate(time:number):string{return new Date(time).toLocaleDateString(undefined,{day:"numeric",month:"short",timeZone:"UTC"});}

export default async function DashboardPage(){
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const [scope]=await db.select({participantId:participants.id,alias:participants.alias,timeZone:participants.timeZone,hasPhoto:participants.photoStorageKey,groupId:groups.id,groupName:groups.name}).from(participants).innerJoin(groups,eq(groups.id,participants.groupId)).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).where(and(eq(participants.userId,session.user.id),eq(memberships.status,"active"),eq(participants.participationStatus,"active"))).limit(1);
  if(scope){const [events,profiles]=await Promise.all([db.select({purpose:consentEvents.purpose,decision:consentEvents.decision,occurredAt:consentEvents.occurredAt}).from(consentEvents).where(eq(consentEvents.participantId,scope.participantId)),db.select({id:scoringProfiles.id}).from(scoringProfiles).where(eq(scoringProfiles.participantId,scope.participantId)).limit(1)]);if(onboardingStep({decisions:latestConsentDecisions(events),hasScoringProfile:profiles.length>0})!=="complete")redirect("/welcome");}
  if(!scope)return <main className="auth-shell"><section className="auth-card"><h1>Active participant profile required</h1><p className="meta">Profile unavailable</p></section></main>;
  const now=new Date();
  const notices=<ExpiryNotices notices={await openNotices(scope.participantId)}/>;
  const streak=weeklyStreak({submittedAt:(await db.select({createdAt:measurements.createdAt}).from(measurements).where(eq(measurements.participantId,scope.participantId))).map(row=>row.createdAt.toISOString()),timeZone:scope.timeZone,asOf:now.toISOString()});
  const [published]=await db.select({seasonId:seasons.id,seasonName:seasons.name,startsOn:seasons.startsOn,endsOn:seasons.endsOn,endedAt:seasons.endedAt,runId:publications.runId,sequence:publications.sequence,publishedAt:publications.publishedAt,rules:scoringConfigs.rules,asOf:sql<string|null>`${calculationRuns.inputManifest}->>'asOf'`}).from(seasons).innerJoin(publications,eq(publications.id,seasons.currentPublicationId)).innerJoin(calculationRuns,eq(calculationRuns.id,publications.runId)).innerJoin(scoringConfigs,eq(scoringConfigs.id,seasons.configId)).where(and(eq(seasons.groupId,scope.groupId),eq(publications.state,"published"))).orderBy(desc(publications.publishedAt)).limit(1);
  if(!published){const start=await seasonStartFor(scope.groupId,scope.participantId,now);return <><AppBar active="home"/><main className="settings-shell dashboard-shell"><InstallCard/>{notices}<header className="page-header"><h1>{start?`Hello, ${scope.alias}`:"No score yet"}</h1><p className="meta">{scope.groupName}</p></header>{start?<SeasonStarting start={start}/>:<p className="lede">Keep adding readings. Your score appears here after the first update.</p>}<p className="home-note">{streakText(streak)}</p><div className="actions"><Link className="button primary" href="/measurements/new">Add a reading</Link><Link className="button ghost" href="/history">Your readings</Link></div></main></>;}
  const [snapshot,awards,updates]=await Promise.all([
    db.select().from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,published.runId),eq(scoreSnapshots.participantId,scope.participantId))).limit(1).then(rows=>rows[0]),
    db.select({id:badgeAwards.id,title:badgeAwards.title,explanation:badgeAwards.explanation}).from(badgeAwards).where(and(eq(badgeAwards.runId,published.runId),eq(badgeAwards.participantId,scope.participantId))).orderBy(badgeAwards.badgeKey,badgeAwards.marker),
    db.select({id:publications.id,runId:publications.runId,publishedAt:publications.publishedAt}).from(publications).where(and(eq(publications.seasonId,published.seasonId),eq(publications.state,"published"))),
  ]);
  if(!snapshot)return <><AppBar active="home"/><main className="settings-shell dashboard-shell"><InstallCard/><section className="panel empty-state"><h1>You are not in the latest update</h1><p>You joined after it was published. Your score appears after the next update.</p><Link className="button ghost" href="/leaderboard">See the leaderboard</Link></section></main></>;
  const previousPublication=comparisonPublication(updates,published);
  const previousSnapshot=previousPublication?await db.select({overallRank:scoreSnapshots.overallRank}).from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,previousPublication.runId),eq(scoreSnapshots.participantId,scope.participantId))).limit(1).then(rows=>rows[0]):undefined;
  const verified=verifiedMarkers(snapshot.trace,await verifiedMeasurementIds(scoredMeasurementIds(snapshot.trace))).verified;
  const rules=record(published.rules);const healthShare=typeof rules.healthShare==="string"?rules.healthShare:"70";const improvementShare=typeof rules.improvementShare==="string"?rules.improvementShare:"30";
  const activeMarkers=markerKeys.filter(marker=>strings(rules.activeMarkers).includes(marker));
  const rows=buildHomeMarkers({trace:snapshot.trace,activeMarkers,healthShare,improvementShare});
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:safeZone(scope.timeZone),year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  const expiring=expiringSoon({trace:snapshot.trace,today,activeMarkers});
  const next=improveNext({trace:snapshot.trace,healthShare});
  const heldAwards=awardsHeldBy(await categoryAwardsForRun(published.runId,published.rules),scope.participantId);
  const awardsFinal=standingsAreFinal({seasonEnded:published.endedAt!==null,seasonEndsOn:published.endsOn,asOf:published.asOf});
  const ranked=snapshot.overallRank!==null&&snapshot.overallScore!==null;
  const movement=ranked&&typeof previousSnapshot?.overallRank==="number"?previousSnapshot.overallRank-snapshot.overallRank!:null;
  // The season strip: where today and each score update fall between the season's first and last day.
  const seasonStart=Date.parse(`${published.startsOn}T00:00:00Z`);const seasonEnd=Date.parse(`${published.endsOn}T23:59:59Z`);
  const along=(time:number)=>`${(Math.min(1,Math.max(0,(time-seasonStart)/(seasonEnd-seasonStart)))*100).toFixed(2)}%`;
  const ticks=[0,1,2,3].map(step=>seasonStart+(seasonEnd-seasonStart)*step/3);
  const remaining=daysLeft(published.endsOn,now);
  const seasonSummary=`${published.seasonName}: ${shortDate(seasonStart)} to ${shortDate(seasonEnd)}, ${remaining.toLowerCase()}, ${updates.length} score update${updates.length===1?"":"s"} so far`;
  return <><AppBar active="home"/><main className="settings-shell dashboard-shell"><InstallCard/>{notices}
    <div className="home-layout">
      <div className="home-lead">
        <header className="home-identity"><div><h1>Hello, {scope.alias}</h1><p className="meta">{published.seasonName} · {remaining} · {lastUpdated(published.publishedAt,now,scope.timeZone)}</p></div><Link href={`/participants/${scope.participantId}`} aria-label="See how others see you">{scope.hasPhoto?<Image src={`/api/participants/${scope.participantId}/photo`} alt="" width={44} height={44} unoptimized/>:<span className="mini-avatar" aria-hidden="true">{scope.alias.slice(0,2).toUpperCase()}</span>}</Link></header>
        <PinHero
          left={{value:snapshot.healthScore===null?"—":displayScore(snapshot.healthScore),label:"current health",chip:<>Improvement {snapshot.improvementScore===null?"—":displayScore(snapshot.improvementScore)}</>}}
          right={{value:ranked?displayScore(snapshot.overallScore!):"—",label:"your score",chip:ranked?<>Rank #{snapshot.overallRank}{movement===null?"":movement===0?" · no change this week":<> · {movement>0?"up":"down"} {Math.abs(movement)} this week</>}</>:"Not on the board yet"}}
        />
        <div className="season-tray"><div className="field season-strip" role="img" aria-label={seasonSummary}><div className="season-ticks">{ticks.map((time,index)=><span className={`season-tick${index===0?" is-first":index===ticks.length-1?" is-last":""}`} key={time} style={{left:along(time)}}>{shortDate(time)}</span>)}{updates.map(update=><span className="season-update" key={update.id} style={{left:along(update.publishedAt.getTime())}}/>)}{!published.endedAt&&now.getTime()<=seasonEnd&&<span className="season-now" style={{left:along(now.getTime())}}>Now</span>}</div></div></div>
        {record(rules.badgePolicy).weeklyStreak!==false&&<p className="home-note">{streakText(streak)}</p>}
        {expiring.length>0&&<div className="home-note expiring-soon"><strong>Expiring soon</strong><ul>{expiring.map(item=><li key={item.marker}>{markerLabels[item.marker]} stops counting {item.expiresOn===today?"today":`on ${longDay(item.expiresOn)}`}. <Link href="/measurements/new">Add a new reading</Link></li>)}</ul></div>}
        {!ranked&&<p className="home-note">You are not on the board yet: {unrankedReason(snapshot.trace).toLowerCase()}. <Link href="/measurements/new">Add a reading</Link></p>}
        {next&&<p className="home-note improve-next">{next.kind==="missing"?<>Next: add your {markerLabels[next.marker]} readings so it counts towards your score.</>:<>Biggest opportunity: <strong>{markerLabels[next.marker]}</strong> (up to +{displayScore(next.points)} points available)</>}</p>}
      </div>
      <div>
        <div className="home-section"><h2>Your markers</h2><Link href="/history">Your readings</Link></div>
        <ul className="marker-fields">{rows.map(row=><li key={row.marker}><Link className={`marker-field ${markerStyle[row.marker].field}`} href={`/progress#${row.marker}`}>
          <span className="field-top"><span className="field-name">{markerLabels[row.marker]}{row.counted&&<small>{verified.includes(row.marker)?<><Icon name="verified" size={14}/>Verified</>:"Self-reported"}</small>}</span><span className="glass-tile"><Icon name="arrow-up-right" size={18}/></span></span>
          <LineArt kind={markerStyle[row.marker].art}/>
          <span className="field-bottom">
            {row.reading===null?<span className="field-value is-empty">{row.counted?"—":"No reading yet"}</span>:<span className="field-value">{row.reading}{row.unit&&<small>{row.unit}</small>}</span>}
            <span className="field-change">{row.change!==null&&<>{row.baselineReading} → {row.reading} ({row.change})</>}</span>
            <span className="field-foot"><span>Score {row.score===null?"—":displayScore(row.score)}</span>{row.contribution===null?<span>{row.counted?"—":"Not counted yet"}</span>:<span><strong>+{displayScore(row.contribution)}</strong> points</span>}</span>
          </span>
        </Link></li>)}</ul>
        {heldAwards.length+awards.length>0&&<div className="home-section"><h2>Awards and badges</h2></div>}
        {heldAwards.length+awards.length>0&&<section className="award-strip" aria-label="Your awards and badges">{heldAwards.map(award=><span className="category-award" key={award.key} title={awardsFinal?"Final award for the season":"You hold this award right now"}><Icon name="award" size={16}/>{award.title}{awardsFinal?"":" (current holder)"}</span>)}{awards.map(award=><span key={award.id} title={award.explanation}><Icon name="verified" size={16}/>{award.title}</span>)}</section>}
      </div>
    </div>
    <p className="safety-line">A game score from your readings, not medical advice.</p>
  </main></>;
}
