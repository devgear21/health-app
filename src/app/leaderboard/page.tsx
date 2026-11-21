import { and, desc, eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";

import { scoredMeasurementIds } from "@/domain/evidence/verification";
import { buildLeaderboardTable, comparisonPublication, displayScore, lastUpdated, type BoardKey, type LeaderboardRow } from "@/domain/leaderboard/projection";
import { standingsAreFinal } from "@/domain/scheduling/standings";
import { auth } from "@/server/auth/auth";
import { categoryAwardsForRun } from "@/server/services/category-awards";
import { seasonStartFor } from "@/server/services/season-start";
import { verifiedMeasurementIds } from "@/server/services/verification";
import { db } from "@/server/db";
import { groups, memberships, calculationRuns, participants, publications, scoreSnapshots, scoringConfigs, seasons } from "@/server/db/schema";
import { AppBar } from "@/ui/app-bar";
import { Icon } from "@/ui/icons";
import { SeasonStarting } from "@/ui/season-start";

const boardColumns:Array<{board:BoardKey;title:string}>=[{board:"health",title:"Health"},{board:"improvement",title:"Improvement"},{board:"overall",title:"Overall"}];
const boardNames:Record<BoardKey,string>={overall:"Overall",health:"Current health",improvement:"Most improved"};
const sortOrder:BoardKey[]=["overall","health","improvement"];
const markerLabels:Record<string,string>={vo2:"VO₂",waist_height:"Waist / height",hba1c:"HbA1c",resting_heart_rate:"Resting heart rate",body_fat:"Body fat",sleep:"Sleep"};
const boardHref=(board:BoardKey)=>board==="overall"?"/leaderboard":`/leaderboard?by=${board}`;

function Movement({movement}:{movement:LeaderboardRow["rankMovement"]}){
  if(movement===null)return <small className="movement">New</small>;
  if(movement===0)return <small className="movement" aria-label="No change this week">—</small>;
  return <small className={`movement ${movement>0?"movement-up":"movement-down"}`} aria-label={`${movement>0?"Up":"Down"} ${Math.abs(movement)} this week`}><Icon name={movement>0?"arrow-up":"arrow-down"} size={12}/>{Math.abs(movement)}</small>;
}

function Identity({participantId,alias,hasPhoto,isViewer}:{participantId:string;alias:string;hasPhoto:boolean;isViewer:boolean}){
  return <span className="board-identity">{hasPhoto?<Image src={`/api/participants/${participantId}/photo`} alt="" width={36} height={36} unoptimized/>:<span className="mini-avatar" aria-hidden="true">{alias.slice(0,2).toUpperCase()}</span>}<Link className="board-name" href={`/participants/${participantId}`}><strong>{alias}{isViewer?" · You":""}</strong></Link></span>;
}

export default async function LeaderboardPage(props:{searchParams:Promise<{by?:string}>}){
  const {by}=await props.searchParams;const orderBy:BoardKey=by==="health"||by==="improvement"?by:"overall";
  const session=await auth.api.getSession({headers:await headers()});if(!session)redirect("/sign-in");
  const [scope]=await db.select({groupId:groups.id,groupName:groups.name,viewerParticipantId:participants.id,viewerTimeZone:participants.timeZone}).from(memberships).innerJoin(groups,eq(groups.id,memberships.groupId)).leftJoin(participants,and(eq(participants.groupId,memberships.groupId),eq(participants.userId,memberships.userId))).where(and(eq(memberships.userId,session.user.id),eq(memberships.status,"active"))).limit(1);
  if(!scope)return <main className="auth-shell"><section className="auth-card"><h1>Active membership required</h1><p className="meta">Access restricted</p></section></main>;
  const [published]=await db.select({seasonId:seasons.id,seasonName:seasons.name,seasonEndedAt:seasons.endedAt,seasonEndsOn:seasons.endsOn,publicationId:publications.id,runId:publications.runId,sequence:publications.sequence,publishedAt:publications.publishedAt,rules:scoringConfigs.rules,asOf:sql<string|null>`${calculationRuns.inputManifest}->>'asOf'`}).from(seasons).innerJoin(publications,eq(publications.id,seasons.currentPublicationId)).innerJoin(calculationRuns,eq(calculationRuns.id,publications.runId)).innerJoin(scoringConfigs,eq(scoringConfigs.id,seasons.configId)).where(and(eq(seasons.groupId,scope.groupId),eq(publications.state,"published"))).orderBy(desc(publications.publishedAt)).limit(1);
  if(!published){const start=await seasonStartFor(scope.groupId,scope.viewerParticipantId);return <><AppBar active="board"/><main className="settings-shell leaderboard-shell"><header className="page-header"><h1>{start?"Season starting":"No scores yet"}</h1><p className="meta">{scope.groupName}</p></header>{start?<SeasonStarting start={start}/>:<section className="panel empty-state"><p>Scores appear here after the first update.</p></section>}</main></>;}
  const history=await db.select({runId:publications.runId,publishedAt:publications.publishedAt}).from(publications).where(and(eq(publications.seasonId,published.seasonId),eq(publications.state,"published")));
  const previous=comparisonPublication(history,published);
  const [people,currentRows,previousRows]=await Promise.all([
    db.select({id:participants.id,alias:participants.alias,privacyPreset:participants.privacyPreset,hasPhoto:participants.photoStorageKey}).from(participants).where(and(eq(participants.groupId,scope.groupId),eq(participants.participationStatus,"active"))).orderBy(participants.alias).then(rows=>rows.map(row=>({...row,hasPhoto:Boolean(row.hasPhoto)}))),
    db.select({participantId:scoreSnapshots.participantId,eligibility:scoreSnapshots.eligibility,healthScore:scoreSnapshots.healthScore,improvementScore:scoreSnapshots.improvementScore,overallScore:scoreSnapshots.overallScore,healthRank:scoreSnapshots.healthRank,improvementRank:scoreSnapshots.improvementRank,overallRank:scoreSnapshots.overallRank,trace:scoreSnapshots.trace,reasonCodes:scoreSnapshots.reasonCodes}).from(scoreSnapshots).where(eq(scoreSnapshots.runId,published.runId)),
    previous?db.select({participantId:scoreSnapshots.participantId,eligibility:scoreSnapshots.eligibility,healthScore:scoreSnapshots.healthScore,improvementScore:scoreSnapshots.improvementScore,overallScore:scoreSnapshots.overallScore,healthRank:scoreSnapshots.healthRank,improvementRank:scoreSnapshots.improvementRank,overallRank:scoreSnapshots.overallRank,trace:scoreSnapshots.trace,reasonCodes:scoreSnapshots.reasonCodes}).from(scoreSnapshots).where(eq(scoreSnapshots.runId,previous.runId)):Promise.resolve([]),
  ]);
  const verifiedIds=await verifiedMeasurementIds(currentRows.flatMap(row=>scoredMeasurementIds(row.trace)));
  const table=buildLeaderboardTable({participants:people,current:currentRows,previous:previousRows,verifiedMeasurementIds:verifiedIds},orderBy);
  const categoryAwards=await categoryAwardsForRun(published.runId,published.rules);
  const awardsFinal=standingsAreFinal({seasonEnded:published.seasonEndedAt!==null,seasonEndsOn:published.seasonEndsOn,asOf:published.asOf});
  return <><AppBar active="board"/><main className="settings-shell leaderboard-shell">
    <header className="page-header"><h1>Season standings</h1><p className="meta">{scope.groupName} · {published.seasonName} · {lastUpdated(published.publishedAt,new Date(),scope.viewerTimeZone??undefined)}</p></header>
    <nav className="board-sort" aria-label="Order the standings by">{sortOrder.map(board=><Link key={board} href={boardHref(board)} aria-current={board===orderBy?"true":undefined}>{boardNames[board]}</Link>)}</nav>
    <section className="panel board-table-panel"><table className="board-table"><caption>Ordered by {boardNames[orderBy]} · movement this week</caption><thead><tr><th scope="col">Rank</th><th scope="col">Participant</th>{boardColumns.map(({board,title})=><th scope="col" className={`score-column${board===orderBy?" is-active":""}`} key={board} aria-sort={board===orderBy?"descending":undefined}><Link href={boardHref(board)} className={board===orderBy?"is-active":""}>{title}</Link></th>)}</tr></thead><tbody>{table.ranked.map(row=><tr className={row.participantId===scope.viewerParticipantId?"is-viewer":""} key={row.participantId}><td><span className="rank">{row.rank}</span><Movement movement={row.rankMovement}/></td><td><span className="board-person"><Identity participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} isViewer={row.participantId===scope.viewerParticipantId}/>{row.verification.verified>0&&<span className="verified-chip" title="Markers backed by an imported reading or an attached report">{row.verification.verified}/{row.verification.scored} verified</span>}{row.coverage&&<span className="coverage-chip" title={`Scored on ${row.coverage.covered} of ${row.coverage.active} markers`}>{row.coverage.covered}/{row.coverage.active}</span>}{row.expired&&<small className="expired-note">{row.expired}</small>}{row.markerScores&&<span className="marker-chips">{Object.entries(row.markerScores).map(([marker,score])=><span key={marker}>{markerLabels[marker]??marker} {displayScore(score)}</span>)}</span>}</span></td>{boardColumns.map(({board})=><td className={`score-column${board===orderBy?" is-active":""}`} key={board}>{displayScore(row.scores[board])}</td>)}</tr>)}{table.unranked.map(row=><tr className={`is-unranked${row.participantId===scope.viewerParticipantId?" is-viewer":""}`} key={row.participantId}><td><span className="rank">–</span></td><td><span className="board-person"><Identity participantId={row.participantId} alias={row.alias} hasPhoto={row.hasPhoto} isViewer={row.participantId===scope.viewerParticipantId}/><small>{row.reason}</small></span></td><td className="score-column" colSpan={3}>Not ranked yet</td></tr>)}</tbody></table>{table.ranked.length===0&&table.unranked.length===0&&<p className="empty-state">No one is on the board yet.</p>}</section>
    {categoryAwards.length>0&&<section className="panel category-awards"><div className="section-heading"><div><h2>Awards</h2><p className="meta">{awardsFinal?"Final":"Current holders"}</p></div></div><div>{categoryAwards.map(award=><article key={award.key}><span aria-hidden="true"><Icon name="award"/></span><div><strong>{award.title}</strong><p>{award.winners.map((winner,index)=><span key={winner.participantId}>{index>0&&" · "}<Link href={`/participants/${winner.participantId}`}>{winner.alias}</Link></span>)}</p></div></article>)}</div></section>}
  </main></>;
}
