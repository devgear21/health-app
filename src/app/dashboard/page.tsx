import { and, eq, isNotNull } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { buildHomeMarkers, expiringSoon, improveNext, withUnit } from "@/domain/dashboard/home";
import { weeklyStreak } from "@/domain/engagement/badges";
import { awardsHeldBy } from "@/domain/engagement/category-awards";
import { scoredMeasurementIds, verifiedMarkers } from "@/domain/evidence/verification";
import { displayScore, lastUpdated, unrankedReason } from "@/domain/leaderboard/projection";
import { latestConsentDecisions } from "@/domain/profiles/consent";
import { onboardingStep } from "@/domain/profiles/scoring-attributes";
import { auth } from "@/server/auth/auth";
import { categoryAwardsForRun } from "@/server/services/category-awards";
import { seasonStartFor } from "@/server/services/season-start";
import { currentStandings } from "@/server/services/standings";
import { streakSubmissionTimes } from "@/server/services/streak";
import { verifiedMeasurementIds } from "@/server/services/verification";
import { currentSeasonOf, participantRosterPlaces } from "@/server/services/season-roster";
import { db } from "@/server/db";
import { competesIn } from "@/server/db/competing";
import { badgeAwards, consentEvents, groups, memberships, participants, scoreSnapshots, scoringProfiles } from "@/server/db/schema";
import { AppBar } from "@/ui/app-bar";
import { Avatar } from "@/ui/avatar";
import { Greeting } from "@/ui/greeting";
import { InstallCard } from "@/ui/install-card";
import { ExpiryNotices } from "@/ui/expiry-notices";
import { openNotices, openReplyNotices } from "@/server/services/notices";
import { ReplyNotices } from "@/ui/reply-notices";
import { ArrowDisc, Icon } from "@/ui/icons";
import { MarkerArt } from "@/ui/marker-art";
import { NotCompeting } from "@/ui/not-competing";
import { SeasonStarting } from "@/ui/season-start";
import { isMarkerKey, logReadingHref, markerLabels, markerOrder } from "@/domain/policies/markers";
import { DAY_MS, localDate, safeTimeZone } from "@/domain/dates";


function record(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};}
function strings(value:unknown):string[]{return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];}
function daysLeft(endsOn:string,now:Date):string{const days=Math.ceil((Date.parse(`${endsOn}T23:59:59Z`)-now.getTime())/DAY_MS);return days<0?"Season ended":days===0?"Last day":`${days} day${days===1?"":"s"} left`;}
function streakText(weeks:number):string{return weeks===0?"No weekly streak yet: add a reading this week to start one.":`Weekly streak: ${weeks} week${weeks===1?"":"s"} in a row with a reading.`;}
function longDay(day:string):string{return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"});}
function shortDate(time:number):string{return new Date(time).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});}
const gap=(above:string,below:string)=>displayScore(String(Math.max(0,Number(above)-Number(below))));
/** A change such as "-0.010" or "+4.0" reads as good or bad depending on the marker's direction; the sign alone isn't enough. */
const lowerIsBetter=new Set(["waist_height","hba1c","resting_heart_rate","body_fat"]);
function changeTone(marker:string,change:string|null):string{if(!change)return "";const value=Number(change.replace("−","-").split(" ")[0]);if(!value)return "";return (value<0)===lowerIsBetter.has(marker)?"change-good":"change-bad";}

export default async function DashboardPage(){
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const [scope]=await db.select({participantId:participants.id,alias:participants.alias,timeZone:participants.timeZone,hasPhoto:participants.photoStorageKey,groupId:groups.id,groupName:groups.name}).from(participants).innerJoin(groups,eq(groups.id,participants.groupId)).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).where(and(eq(participants.userId,session.user.id),eq(memberships.status,"active"),eq(participants.participationStatus,"active"))).limit(1);
  if(scope){const [events,profiles]=await Promise.all([db.select({purpose:consentEvents.purpose,decision:consentEvents.decision,occurredAt:consentEvents.occurredAt}).from(consentEvents).where(eq(consentEvents.participantId,scope.participantId)),db.select({id:scoringProfiles.id}).from(scoringProfiles).where(eq(scoringProfiles.participantId,scope.participantId)).limit(1)]);if(onboardingStep({decisions:latestConsentDecisions(events),hasScoringProfile:profiles.length>0})!=="complete")redirect("/welcome");}
  if(!scope)return <main className="auth-shell"><section className="auth-card"><h1>Active participant profile required</h1><p className="meta">Profile unavailable</p></section></main>;
  const me=<Link href="/profile/settings" aria-label="You"><Avatar participantId={scope.participantId} alias={scope.alias} hasPhoto={Boolean(scope.hasPhoto)} size={40} me/></Link>;
  const now=new Date();
  const [openNoticeList,replyNoticeList,submittedAt,published,rosterPlaces]=await Promise.all([openNotices(scope.participantId),openReplyNotices(scope.participantId),streakSubmissionTimes(scope.participantId),currentStandings(scope.groupId),participantRosterPlaces(scope.participantId)]);
  const notices=<><ReplyNotices notices={replyNoticeList}/><ExpiryNotices notices={openNoticeList}/></>;
  const streak=weeklyStreak({submittedAt,timeZone:scope.timeZone,asOf:now.toISOString()});
  // Only competing participants have standings: anyone else in the current season sees why, and can accept if their place allows it.
  // The current season can be a newer one than the standings on show (a season starting after the last one ended).
  const currentSeason=await currentSeasonOf(scope.groupId,published?.seasonId??null);
  const place=currentSeason?rosterPlaces.find(candidate=>candidate.seasonId===currentSeason.id):undefined;
  if(currentSeason&&place?.state!=="competing")return <><AppBar active="home" right={me}/><main className="settings-shell dashboard-shell"><InstallCard/>{notices}<NotCompeting seasonId={currentSeason.id} seasonName={currentSeason.name} canAccept={place?.replies.includes("accept")??false}/></main></>;
  if(!published){const start=await seasonStartFor(scope.groupId,scope.participantId,now);return <><AppBar active="home" right={me}/><main className="settings-shell dashboard-shell"><InstallCard/>{notices}<header className="page-header"><p className="lead">{scope.groupName}</p><h1>{start?`Hello, ${scope.alias}`:"No score yet"}</h1></header>{start?<SeasonStarting start={start}/>:<p className="lede">Keep adding readings. Your score appears here after the first update.</p>}<p className="home-note">{streakText(streak)}</p><div className="actions"><Link className="button primary" href="/measurements/new">Log a reading</Link><Link className="button outline" href="/history">Your readings</Link></div>{currentSeason&&<p className="meta"><Link href={`/seasons/${currentSeason.id}/participants`}>See everyone in this season</Link></p>}</main></>;}
  const updates=published.history;
  const previousPublication=published.previous;
  const [snapshot,awards,previousSnapshot,categoryAwards,board]=await Promise.all([
    db.select().from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,published.runId),eq(scoreSnapshots.participantId,scope.participantId))).limit(1).then(rows=>rows[0]),
    db.select({id:badgeAwards.id,title:badgeAwards.title,explanation:badgeAwards.explanation,marker:badgeAwards.marker}).from(badgeAwards).where(and(eq(badgeAwards.runId,published.runId),eq(badgeAwards.participantId,scope.participantId))).orderBy(badgeAwards.badgeKey,badgeAwards.marker),
    previousPublication?db.select({overallRank:scoreSnapshots.overallRank}).from(scoreSnapshots).where(and(eq(scoreSnapshots.runId,previousPublication.runId),eq(scoreSnapshots.participantId,scope.participantId))).limit(1).then(rows=>rows[0]):undefined,
    categoryAwardsForRun(published.runId,published.rules),
    // Score and rank are what every member may see of everyone, whatever their sharing choice.
    db.select({participantId:scoreSnapshots.participantId,rank:scoreSnapshots.overallRank,score:scoreSnapshots.overallScore,alias:participants.alias,hasPhoto:participants.photoStorageKey}).from(scoreSnapshots).innerJoin(participants,eq(participants.id,scoreSnapshots.participantId)).where(and(eq(scoreSnapshots.runId,published.runId),isNotNull(scoreSnapshots.overallRank),competesIn(published.seasonId,participants.id))).then(rows=>rows.sort((a,b)=>a.rank!-b.rank!)),
  ]);
  if(!snapshot)return <><AppBar active="home" right={me}/><main className="settings-shell dashboard-shell"><InstallCard/>{notices}<section className="panel empty-state"><h1>You are not in the latest update</h1><p>You joined after it was published. Your score appears after the next update.</p><Link className="button outline" href="/leaderboard">See the standings</Link></section></main></>;
  const verified=verifiedMarkers(snapshot.trace,await verifiedMeasurementIds(scoredMeasurementIds(snapshot.trace))).verified;
  const rules=record(published.rules);const healthShare=typeof rules.healthShare==="string"?rules.healthShare:"70";const improvementShare=typeof rules.improvementShare==="string"?rules.improvementShare:"30";
  const activeMarkers=markerOrder.filter(marker=>strings(rules.activeMarkers).includes(marker));
  const rows=buildHomeMarkers({trace:snapshot.trace,activeMarkers,healthShare,improvementShare});
  const weights=record(record(snapshot.trace).markers);
  const weightOf=(marker:string)=>{const weight=record(weights[marker]).weight;return typeof weight==="string"?displayScore(weight):null;};
  const today=localDate(now,safeTimeZone(scope.timeZone));
  const expiring=expiringSoon({trace:snapshot.trace,today,activeMarkers});
  const next=improveNext({trace:snapshot.trace,healthShare});
  const heldAwards=awardsHeldBy(categoryAwards,scope.participantId);
  const awardsFinal=published.final;
  const ranked=snapshot.overallRank!==null&&snapshot.overallScore!==null;
  const movement=ranked&&typeof previousSnapshot?.overallRank==="number"?previousSnapshot.overallRank-snapshot.overallRank!:null;
  // Neighbours are the nearest players with a strictly better or worse rank; a tied player is neither ahead nor behind.
  const myRank=snapshot.overallRank;
  const above=ranked?board.filter(row=>row.rank!<myRank!).at(-1):undefined;
  const below=ranked?board.find(row=>row.rank!>myRank!):undefined;
  const ordered=[...rows].sort((a,b)=>(a.marker===next?.marker?-1:b.marker===next?.marker?1:0));
  const seasonStart=Date.parse(`${published.startsOn}T00:00:00Z`);const seasonEnd=Date.parse(`${published.endsOn}T23:59:59Z`);
  const along=Math.min(1,Math.max(0,(now.getTime()-seasonStart)/(seasonEnd-seasonStart)));
  const remaining=daysLeft(published.endsOn,now);
  const seasonSummary=`${published.seasonName}: ${shortDate(seasonStart)} to ${shortDate(seasonEnd)}, ${remaining.toLowerCase()}, ${updates.length} score update${updates.length===1?"":"s"} so far`;
  const headline=!ranked?`Hello, ${scope.alias}`:above?`${gap(above.score!,snapshot.overallScore!)} points behind ${(above.alias)}`:"You're leading";
  const glow="var(--glow-tone)";
  return <><AppBar active="home" right={me}/><main className="settings-shell dashboard-shell"><InstallCard/>
    <header className="greeting"><Greeting name={scope.alias}/><p className="greeting-date">{published.seasonName}, {remaining.toLowerCase()}</p></header>
    <p className="home-headline">{headline}</p>
    <section className="neighbours" aria-label="Players near you" style={{"--glow":glow} as CSSProperties}>
      <span className="glow" aria-hidden="true"/>
      {above?<Link className="neighbour is-above" href={`/participants/${above.participantId}`} aria-label={`${above.alias}, rank ${above.rank}, ${displayScore(above.score!)}`}><Avatar participantId={above.participantId} alias={above.alias} hasPhoto={Boolean(above.hasPhoto)} size={72}/></Link>:<span/>}
      <div className="neighbour-me"><span className="ring"><Avatar participantId={scope.participantId} alias={scope.alias} hasPhoto={Boolean(scope.hasPhoto)} size={112} me/></span><span className="score-pill">{ranked?displayScore(snapshot.overallScore!):"—"}</span></div>
      {below?<Link className="neighbour is-below" href={`/participants/${below.participantId}`} aria-label={`${below.alias}, rank ${below.rank}, ${displayScore(below.score!)}`}><Avatar participantId={below.participantId} alias={below.alias} hasPhoto={Boolean(below.hasPhoto)} size={72}/></Link>:<span/>}
    </section>
    <p className="home-rank">{ranked?<><strong>#{snapshot.overallRank} You</strong>{movement===null?null:movement===0?<span className="chip plain">No change</span>:<span className={`chip ${movement>0?"good":"bad"}`}><Icon name={movement>0?"arrow-up":"arrow-down"} size={13}/>{Math.abs(movement)} this week</span>}</>:<span className="chip plain">Not on the board yet</span>}</p>
    <p className="meta">{below?`${(below.alias)} is ${gap(snapshot.overallScore!,below.score!)} behind you`:lastUpdated(published.publishedAt,now,scope.timeZone)}</p>
    <div className="score-tiles">
      <Link className="score-tile is-dark" href="/leaderboard?by=health"><span>Current health{snapshot.healthRank!==null&&<> #{snapshot.healthRank}</>}</span><span><span className="tile-value">{snapshot.healthScore===null?"—":displayScore(snapshot.healthScore)}</span><ArrowDisc dark={false}/></span></Link>
      <Link className="score-tile" href="/leaderboard?by=improvement"><span>Improvement{snapshot.improvementRank!==null&&<> #{snapshot.improvementRank}</>}</span><span><span className="tile-value">{snapshot.improvementScore===null?"—":displayScore(snapshot.improvementScore)}</span><ArrowDisc/></span></Link>
    </div>
    <p className="quiet">Overall is {healthShare}% current health and {improvementShare}% improvement.</p>
    <div style={{marginTop:"1rem"}}>{notices}</div>
    <section className="season-card" aria-label={seasonSummary}>
      <div className="season-card-ends"><span>{shortDate(seasonStart)}</span><strong>{published.seasonName}</strong><span>{shortDate(seasonEnd)}</span></div>
      <div className="season-bar" aria-hidden="true"><div className="season-bar-fill" style={{width:`${(along*100).toFixed(1)}%`}}/>{!published.endedAt&&now.getTime()<=seasonEnd&&<span className="season-bar-now" style={{left:`${(along*100).toFixed(1)}%`}}/>}</div>
      {record(rules.badgePolicy).weeklyStreak!==false&&<p className="season-card-note"><Icon name="clock" size={18}/><span>{streakText(streak)}</span></p>}
      <p className="season-card-note"><Link href={`/seasons/${published.seasonId}/participants`}>See everyone in this season</Link></p>
    </section>
    {expiring.length>0&&<div className="home-note expiring-soon" style={{marginTop:".75rem"}}><strong>Expiring soon</strong><ul>{expiring.map(item=><li key={item.marker}>{markerLabels[item.marker]} stops counting {item.expiresOn===today?"today":`on ${longDay(item.expiresOn)}`}. <Link href={logReadingHref(item.marker)}>Log a new reading</Link></li>)}</ul></div>}
    {!ranked&&<p className="home-note" style={{marginTop:".75rem"}}>You are not on the board yet: {unrankedReason(snapshot.trace).toLowerCase()}. <Link href="/measurements/new">Log a reading</Link></p>}
    <h2 className="section-title">Your markers</h2>
    <ul className="marker-cards">{ordered.map(row=>{const isNext=next?.marker===row.marker;const weight=weightOf(row.marker);return <li key={row.marker}><Link className={`marker-card${isNext?" is-next":""}`} href={`/progress?marker=${row.marker}`}>
      <span className="marker-card-body">
        {isNext&&<span className="chip brand">{next.kind==="missing"?"Next play: add your readings":`Next play: up to +${displayScore(next.points)} overall`}</span>}
        <span className="marker-card-name">{markerLabels[row.marker]}{row.counted&&verified.includes(row.marker)&&<Icon name="verified" size={17} label="Verified"/>}</span>
        <span className="marker-card-reading">{row.reading===null?(row.counted?"—":"No reading yet"):withUnit(row.reading,row.unit)}{row.change&&row.change!=="0"&&<> <span className={changeTone(row.marker,row.change)}>{row.change}</span></>}{row.counted&&!verified.includes(row.marker)&&<> · self-reported</>}</span>
        <span className="marker-card-foot"><ArrowDisc dark={!isNext}/>{row.contribution===null?<span>{row.counted?"No points yet":"Not counted yet"}</span>:<span><b>{displayScore(row.contribution)}</b>{weight?` of ${weight} pts`:" points"}</span>}</span>
      </span>
      <span className="marker-card-art"><MarkerArt name={row.marker} size={60}/></span>
    </Link></li>;})}</ul>
    <p className="meta" style={{marginTop:".75rem",textAlign:"center"}}><Link href="/history">All your readings</Link></p>
    {heldAwards.length+awards.length>0&&<><h2 className="section-title">Awards and badges</h2><section aria-label="Your awards and badges">
      {heldAwards.length>0&&<div className="award-list">{heldAwards.map(award=><article className="award-card is-mine" key={award.key}><span aria-hidden="true"><Icon name="award" size={18}/></span><div><strong>{award.title}</strong><p>{awardsFinal?"Final award for the season":"You hold this right now"}</p></div></article>)}</div>}
      {awards.length>0&&<div className="badge-tiles">{awards.map(award=><div className="badge-tile" key={award.id} title={award.explanation}>{isMarkerKey(award.marker)?<span className="badge-art" aria-hidden="true"><MarkerArt name={award.marker} size={34}/></span>:<span aria-hidden="true"><Icon name="verified" size={18}/></span>}<strong>{award.title}</strong></div>)}</div>}
    </section></>}
    <p className="safety-line">A game score built from your readings. It isn&apos;t medical advice.</p>
  </main></>;
}
