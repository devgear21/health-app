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
import { currentSeasonOf } from "@/server/services/season-roster";
import { verifiedMeasurementIds } from "@/server/services/verification";
import { db } from "@/server/db";
import { competesIn } from "@/server/db/competing";
import { groups, memberships, participants, scoreSnapshots } from "@/server/db/schema";
import { AppBar } from "@/ui/app-bar";
import { Avatar } from "@/ui/avatar";
import { Icon } from "@/ui/icons";
import { SeasonStarting } from "@/ui/season-start";
import { isMarkerKey, markerLabels } from "@/domain/policies/markers";

const boardNames:Record<BoardKey,string>={overall:"Overall",health:"Current health",improvement:"Most improved"};
const topPositions=10;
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
  if(!published){const [start,season]=await Promise.all([seasonStartFor(scope.groupId,scope.viewerParticipantId),currentSeasonOf(scope.groupId,null)]);return <><AppBar active="board" title="Standings"/><main className="settings-shell leaderboard-shell"><header className="page-header"><p className="lead">{scope.groupName}</p><h1>{start?"Season starting":"No scores yet"}</h1>{season&&<p className="meta"><Link href={`/seasons/${season.id}/participants`}>See everyone in this season</Link></p>}</header>{start?<SeasonStarting start={start}/>:<section className="panel empty-state"><p>Scores appear here after the first update.</p></section>}</main></>;}
  const previous=published.previous;
  // Only the season's competing participants are on the board: someone who left or was removed drops off before the next update.
  const [people,currentRows,previousRows]=await Promise.all([
    db.select({id:participants.id,alias:participants.alias,privacyPreset:participants.privacyPreset,hasPhoto:participants.photoStorageKey}).from(participants).where(and(eq(participants.groupId,scope.groupId),competesIn(published.seasonId,participants.id))).orderBy(participants.alias).then(rows=>rows.map(row=>({...row,hasPhoto:Boolean(row.hasPhoto)}))),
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
  // The first ten positions show; ties at 10th stay together. Your own row stays visible wherever you are; everyone else below folds away.
  const shownRest=rest.filter(row=>row.rank<=topPositions);
  const viewerBelow=rest.filter(row=>row.rank>topPositions&&row.participantId===viewer);
  // The expanded list keeps everyone in rank order, you included; CSS hides the pinned copy of your row while it is open.
  const hiddenRest=rest.filter(row=>row.rank>topPositions);
  const hiddenOthers=hiddenRest.length-viewerBelow.length;
  const rankedRow=(row:LeaderboardRow)=><li key={row.participantId}><Link className={`board-row${row.participantId===viewer?" is-viewer":""}`} href={`/participants/${row.participantId}`}>
        <span className="rank">{row.rank}</span>
        <Avatar participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} size={36}/>
        <span className="board-person"><Name alias={row.alias} isViewer={row.participantId===viewer} verified={fullyVerified(row)}/><small>{row.coverage&&<>{row.coverage.covered}/{row.coverage.active} · </>}{row.verification.verified>0&&!fullyVerified(row)&&<>{row.verification.verified}/{row.verification.scored} verified · </>}{otherScores(row,orderBy)}</small>{row.markerScores&&<small className="marker-chips" aria-label="Marker scores">{Object.entries(row.markerScores).map(([marker,score])=><span key={marker}>{isMarkerKey(marker)?markerLabels[marker]:marker} {displayScore(score)}</span>)}</small>}{row.expired&&<small className="expired-note">{row.expired}</small>}</span>
        <span className="board-end"><span className="board-score">{displayScore(row.scores[orderBy])}</span><Movement movement={row.rankMovement}/></span>
      </Link></li>;
  const unrankedRow=(row:(typeof table.unranked)[number])=><li key={row.participantId}><Link className={`board-row is-unranked${row.participantId===viewer?" is-viewer":""}`} href={`/participants/${row.participantId}`}>
        <span className="rank">–</span>
        <Avatar participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} size={36}/>
        <span className="board-person"><Name alias={row.alias} isViewer={row.participantId===viewer} verified={false}/><small>{row.reason}</small></span>
        <span className="board-end"><span className="board-score is-quiet">Not ranked yet</span></span>
      </Link></li>;
  const viewerUnranked=table.unranked.filter(row=>row.participantId===viewer);
  const otherUnranked=table.unranked.filter(row=>row.participantId!==viewer);
  // Your awards first; the rest keep their policy order.
  const awards=[...categoryAwards].sort((a,b)=>Number(b.winners.some(w=>w.participantId===viewer))-Number(a.winners.some(w=>w.participantId===viewer)));
  return <><AppBar active="board" title="Standings"/><main className="settings-shell leaderboard-shell">
    <header className="page-header"><p className="lead">{published.seasonName} ends {new Date(`${published.endsOn}T00:00:00Z`).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"})}</p><h1>{scope.groupName}</h1><p className="meta">{lastUpdated(published.publishedAt,new Date(),scope.viewerTimeZone??undefined)}</p><p className="meta"><Link href={`/seasons/${published.seasonId}/participants`}>See everyone in this season</Link></p></header>
    <nav className="segmented board-sort" aria-label="Order the standings by">{sortOrder.map(board=><Link key={board} href={boardHref(board)} aria-current={board===orderBy?"true":undefined} scroll={false}>{boardNames[board]}</Link>)}</nav>
    <h2 className="sr-only">Season standings, ordered by {boardNames[orderBy]}</h2>
    {podium.length>0&&<div className="podium-zone"><span className="glow" aria-hidden="true"/><ol className="podium" aria-label="Top three">
      {podium.map((row,index)=>{const size=index===1?96:72;return <li key={row.participantId}><Link className={`podium-place${row.rank===1?" is-first":""}${row.participantId===viewer?" is-viewer":""}`} href={`/participants/${row.participantId}`}>
        <span className="podium-photo"><Avatar participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} size={size}/><span className="podium-badge">{row.rank}</span></span>
        <strong>{row.participantId===viewer?"You":row.alias}</strong><span>{displayScore(row.scores[orderBy])}</span>
      </Link></li>;})}
    </ol></div>}
    <ol className="board-list">{shownRest.map(rankedRow)}</ol>
    {viewerBelow.length>0&&<ol className="board-list viewer-pin" aria-label="Your position">{viewerBelow.map(rankedRow)}</ol>}
    {hiddenOthers>0&&<details className="more-ranks"><summary><span className="when-closed">Show {hiddenOthers} more</span><span className="when-open">Show fewer</span><Icon name="chevron-right" size={16}/></summary><ol className="board-list">{hiddenRest.map(rankedRow)}</ol></details>}
    {/* Unranked people have no position, so they sit apart from the list: your own row stays visible, everyone else folds away. */}
    {viewerUnranked.length>0&&<ul className="board-list unranked-list">{viewerUnranked.map(unrankedRow)}</ul>}
    {otherUnranked.length>0&&<details className="unranked-group" open={table.ranked.length===0}><summary>Not ranked yet <span className="count">{otherUnranked.length}</span><Icon name="chevron-right" size={16}/></summary><ul className="board-list unranked-list">{otherUnranked.map(unrankedRow)}</ul></details>}
    {table.ranked.length===0&&table.unranked.length===0&&<p className="empty-state">No one is on the board yet.</p>}
    <p className="board-foot"><span><Icon name="verified" size={16}/>Every scored marker backed by an import or a report</span>{activeCount>1&&<span>{activeCount-1}/{activeCount} means a marker is missing. Scores use the markers that are in.</span>}</p>
    {categoryAwards.length>0&&<section className="category-awards" aria-labelledby="awards-heading"><p className="section-lead">{awardsFinal?"Final":"Current holders"}</p><h2 id="awards-heading">Awards</h2><div className="award-list">{awards.map(award=>{const mine=award.winners.some(winner=>winner.participantId===viewer);return <article className={`award-card${mine?" is-mine":""}`} key={award.key}><span aria-hidden="true"><Icon name="award" size={18}/></span><div><strong>{award.title}</strong><p>{award.winners.map((winner,index)=><span key={winner.participantId}>{index>0&&" · "}<Link href={`/participants/${winner.participantId}`}>{winner.participantId===viewer?"You":winner.alias}</Link></span>)}</p></div></article>;})}</div></section>}
  </main></>;
}
