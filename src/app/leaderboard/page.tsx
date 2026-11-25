import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { scoredMeasurementIds } from "@/domain/evidence/verification";
import { buildLeaderboardTable, displayScore, lastUpdated, type BoardKey, type LeaderboardRow } from "@/domain/leaderboard/projection";
import { auth } from "@/server/auth/auth";
import { categoryAwardsForRun } from "@/server/services/category-awards";
import { seasonStartFor } from "@/server/services/season-start";
import { currentStandings } from "@/server/services/standings";
import { verifiedMeasurementIds } from "@/server/services/verification";
import { db } from "@/server/db";
import { groups, memberships, participants, scoreSnapshots } from "@/server/db/schema";
import { AppBar } from "@/ui/app-bar";
import { Avatar } from "@/ui/avatar";
import { Icon } from "@/ui/icons";
import { SeasonStarting } from "@/ui/season-start";
import { isMarkerKey, markerLabels } from "@/domain/policies/markers";

const boardNames:Record<BoardKey,string>={overall:"Overall",health:"Current health",improvement:"Most improved"};
const sortOrder:BoardKey[]=["overall","health","improvement"];
const boardHref=(board:BoardKey)=>board==="overall"?"/leaderboard":`/leaderboard?by=${board}`;
const otherScores=(row:LeaderboardRow,orderBy:BoardKey)=>([["health","Health"],["improvement","Improvement"],["overall","Overall"]] as const).filter(([board])=>board!==orderBy).map(([board,label])=>`${label}\u00a0${displayScore(row.scores[board])}`).join(" · ");

function Movement({movement}:{movement:LeaderboardRow["rankMovement"]}){
  if(movement===null)return <small className="movement">New</small>;
  if(movement===0)return <small className="movement" aria-label="No change this week">same</small>;
  return <small className={`movement chip ${movement>0?"movement-up":"movement-down"}`} aria-label={`${movement>0?"Up":"Down"} ${Math.abs(movement)} this week`}><Icon name={movement>0?"arrow-up":"arrow-down"} size={12}/>{Math.abs(movement)}</small>;
}

function Name({alias,isViewer,verified}:{alias:string;isViewer:boolean;verified:boolean}){
  return <strong>{isViewer?`${alias} · You`:alias}{verified&&<Icon name="verified" size={17} label="All scored markers verified"/>}</strong>;
}

export default async function LeaderboardPage(props:{searchParams:Promise<{by?:string}>}){
  const {by}=await props.searchParams;const orderBy:BoardKey=by==="health"||by==="improvement"?by:"overall";
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const [scope]=await db.select({groupId:groups.id,groupName:groups.name,viewerParticipantId:participants.id,viewerTimeZone:participants.timeZone}).from(memberships).innerJoin(groups,eq(groups.id,memberships.groupId)).leftJoin(participants,and(eq(participants.groupId,memberships.groupId),eq(participants.userId,memberships.userId))).where(and(eq(memberships.userId,session.user.id),eq(memberships.status,"active"))).limit(1);
  if(!scope)return <main className="auth-shell"><section className="auth-card"><h1>Active membership required</h1><p className="meta">Access restricted</p></section></main>;
  const published=await currentStandings(scope.groupId);
  if(!published){const start=await seasonStartFor(scope.groupId,scope.viewerParticipantId);return <><AppBar active="board" title="Standings"/><main className="settings-shell leaderboard-shell"><header className="page-header"><p className="lead">{scope.groupName}</p><h1>{start?"Season starting":"No scores yet"}</h1></header>{start?<SeasonStarting start={start}/>:<section className="panel empty-state"><p>Scores appear here after the first update.</p></section>}</main></>;}
  const previous=published.previous;
  const [people,currentRows,previousRows]=await Promise.all([
    db.select({id:participants.id,alias:participants.alias,privacyPreset:participants.privacyPreset,hasPhoto:participants.photoStorageKey}).from(participants).where(and(eq(participants.groupId,scope.groupId),eq(participants.participationStatus,"active"))).orderBy(participants.alias).then(rows=>rows.map(row=>({...row,hasPhoto:Boolean(row.hasPhoto)}))),
    db.select({participantId:scoreSnapshots.participantId,eligibility:scoreSnapshots.eligibility,healthScore:scoreSnapshots.healthScore,improvementScore:scoreSnapshots.improvementScore,overallScore:scoreSnapshots.overallScore,healthRank:scoreSnapshots.healthRank,improvementRank:scoreSnapshots.improvementRank,overallRank:scoreSnapshots.overallRank,trace:scoreSnapshots.trace,reasonCodes:scoreSnapshots.reasonCodes}).from(scoreSnapshots).where(eq(scoreSnapshots.runId,published.runId)),
    previous?db.select({participantId:scoreSnapshots.participantId,eligibility:scoreSnapshots.eligibility,healthScore:scoreSnapshots.healthScore,improvementScore:scoreSnapshots.improvementScore,overallScore:scoreSnapshots.overallScore,healthRank:scoreSnapshots.healthRank,improvementRank:scoreSnapshots.improvementRank,overallRank:scoreSnapshots.overallRank,trace:scoreSnapshots.trace,reasonCodes:scoreSnapshots.reasonCodes}).from(scoreSnapshots).where(eq(scoreSnapshots.runId,previous.runId)):Promise.resolve([]),
  ]);
  const verifiedIds=await verifiedMeasurementIds(currentRows.flatMap(row=>scoredMeasurementIds(row.trace)));
  const table=buildLeaderboardTable({participants:people,current:currentRows,previous:previousRows,verifiedMeasurementIds:verifiedIds},orderBy);
  const categoryAwards=await categoryAwardsForRun(published.runId,published.rules);
  const awardsFinal=published.final;
  const viewer=scope.viewerParticipantId;
  const activeMarkers=(published.rules as {activeMarkers?:unknown}|null)?.activeMarkers;
  const activeCount=Array.isArray(activeMarkers)?activeMarkers.length:0;
  const fullyVerified=(row:LeaderboardRow)=>row.verification.scored>0&&row.verification.verified===row.verification.scored;
  const podium=table.ranked.length>=3?[table.ranked[1]!,table.ranked[0]!,table.ranked[2]!]:[];
  const rest=podium.length?table.ranked.slice(3):table.ranked;
  return <><AppBar active="board" title="Standings"/><main className="settings-shell leaderboard-shell">
    <header className="page-header"><p className="lead">{published.seasonName} ends {new Date(`${published.endsOn}T00:00:00Z`).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"})}</p><h1>{scope.groupName}</h1><p className="meta">{lastUpdated(published.publishedAt,new Date(),scope.viewerTimeZone??undefined)}</p></header>
    <nav className="segmented board-sort" aria-label="Order the standings by">{sortOrder.map(board=><Link key={board} href={boardHref(board)} aria-current={board===orderBy?"true":undefined} scroll={false}>{boardNames[board]}</Link>)}</nav>
    <h2 className="sr-only">Season standings, ordered by {boardNames[orderBy]}</h2>
    {podium.length>0&&<div className="podium-zone"><span className="glow" aria-hidden="true"/><ol className="podium" aria-label="Top three">
      {podium.map((row,index)=>{const size=index===1?120:92;return <li key={row.participantId}><Link className={`podium-place${row.rank===1?" is-first":""}${row.participantId===viewer?" is-viewer":""}`} href={`/participants/${row.participantId}`}>
        <span className="podium-photo"><Avatar participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} size={size}/><span className="podium-badge">{row.rank}</span></span>
        <strong>{row.participantId===viewer?"You":row.alias}</strong><span>{displayScore(row.scores[orderBy])}</span>
      </Link></li>;})}
    </ol></div>}
    <ol className="board-list" start={podium.length?4:1}>
      {rest.map(row=><li key={row.participantId}><Link className={`board-row${row.participantId===viewer?" is-viewer":""}`} href={`/participants/${row.participantId}`}>
        <span className="rank">{row.rank}</span>
        <Avatar participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} size={44}/>
        <span className="board-person"><Name alias={row.alias} isViewer={row.participantId===viewer} verified={fullyVerified(row)}/><small>{row.coverage&&<>{row.coverage.covered}/{row.coverage.active} · </>}{row.verification.verified>0&&!fullyVerified(row)&&<>{row.verification.verified}/{row.verification.scored} verified · </>}{otherScores(row,orderBy)}</small>{row.markerScores&&<small className="marker-chips" aria-label="Marker scores">{Object.entries(row.markerScores).map(([marker,score])=><span key={marker}>{isMarkerKey(marker)?markerLabels[marker]:marker} {displayScore(score)}</span>)}</small>}{row.expired&&<small className="expired-note">{row.expired}</small>}</span>
        <span className="board-end"><span className="board-score">{displayScore(row.scores[orderBy])}</span><Movement movement={row.rankMovement}/></span>
      </Link></li>)}
      {table.unranked.map(row=><li key={row.participantId}><Link className={`board-row is-unranked${row.participantId===viewer?" is-viewer":""}`} href={`/participants/${row.participantId}`}>
        <span className="rank">–</span>
        <Avatar participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} size={44}/>
        <span className="board-person"><Name alias={row.alias} isViewer={row.participantId===viewer} verified={false}/><small>{row.reason}</small></span>
        <span className="board-end"><span className="board-score is-quiet">Not ranked yet</span></span>
      </Link></li>)}
    </ol>
    {table.ranked.length===0&&table.unranked.length===0&&<p className="empty-state">No one is on the board yet.</p>}
    <p className="board-foot"><span><Icon name="verified" size={16}/>Every scored marker backed by an import or a report</span>{activeCount>1&&<span>{activeCount-1}/{activeCount} means a marker is missing. Scores use the markers that are in.</span>}</p>
    {categoryAwards.length>0&&<section className="category-awards" aria-labelledby="awards-heading"><p className="section-lead">{awardsFinal?"Final":"Current holders"}</p><h2 id="awards-heading">Awards</h2><div className="award-list">{categoryAwards.map(award=>{const mine=award.winners.some(winner=>winner.participantId===viewer);return <article className={`award-card${mine?" is-mine":""}`} key={award.key}><span aria-hidden="true"><Icon name="award" size={18}/></span><div><strong>{award.title}</strong><p>{award.winners.map((winner,index)=><span key={winner.participantId}>{index>0&&" · "}<Link href={`/participants/${winner.participantId}`}>{winner.participantId===viewer?"You":winner.alias}</Link></span>)}</p></div></article>;})}</div></section>}
  </main></>;
}
