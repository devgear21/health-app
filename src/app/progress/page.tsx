import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { pointsAvailable, withUnit } from "@/domain/dashboard/home";
import { buildMarkerGraphs, buildProgressBlocks, buildScoreGraph, parseGraphRange } from "@/domain/dashboard/progress";
import { scoredMeasurementIds, verifiedMarkers } from "@/domain/evidence/verification";
import { displayScore } from "@/domain/leaderboard/projection";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { groups, memberships, participants, publications, scoreSnapshots, scoringConfigs, seasons } from "@/server/db/schema";
import { participantGraphData } from "@/server/services/progress-graphs";
import { verifiedMeasurementIds } from "@/server/services/verification";

import { AppBar } from "@/ui/app-bar";
import { Icon } from "@/ui/icons";
import { Plot, RangeSelector } from "@/ui/line-graph";
import { MarkerArt, markerTone } from "@/ui/marker-art";

import { graphLabels, isMarkerKey, logReadingHref, markerLabels, markerOrder } from "@/domain/policies/markers";

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
const shortDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const tidy = (value: number) => (Math.round(value * 100) / 100).toString();
function signedPoints(points: string): string { const shown = displayScore(points); return shown.startsWith("-") ? `−${shown.slice(1)}` : shown === "0.0" ? shown : `+${shown}`; }


export default async function ProgressPage(props: { searchParams: Promise<{ range?: string; marker?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() }); if (!session) redirect("/sign-in");
  const params = await props.searchParams;
  const range = parseGraphRange(params.range);
  const [scope] = await db.select({ participantId: participants.id, groupId: groups.id }).from(participants).innerJoin(groups, eq(groups.id, participants.groupId)).innerJoin(memberships, and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId))).where(and(eq(participants.userId, session.user.id), eq(memberships.status, "active"), eq(participants.participationStatus, "active"))).limit(1);
  if (!scope) return <main className="auth-shell"><section className="auth-card"><h1>Active participant profile required</h1><p className="meta">Profile unavailable</p></section></main>;
  const [published] = await db.select({ seasonName: seasons.name, runId: publications.runId, publishedAt: publications.publishedAt, rules: scoringConfigs.rules }).from(seasons).innerJoin(publications, eq(publications.id, seasons.currentPublicationId)).innerJoin(scoringConfigs, eq(scoringConfigs.id, seasons.configId)).where(and(eq(seasons.groupId, scope.groupId), eq(publications.state, "published"))).orderBy(desc(publications.publishedAt)).limit(1);
  const snapshot = published ? await db.select({ trace: scoreSnapshots.trace }).from(scoreSnapshots).where(and(eq(scoreSnapshots.runId, published.runId), eq(scoreSnapshots.participantId, scope.participantId))).limit(1).then(rows => rows[0]) : undefined;
  const history = <p className="meta" style={{ marginTop: "1.5rem", textAlign: "center" }}><Link href="/history"><Icon name="history" size={16} /> Every reading you have logged</Link></p>;
  if (!published || !snapshot) return <><AppBar active="progress" title="Progress" /><main className="settings-shell dashboard-shell"><h1 className="sr-only">Your progress</h1><section className="panel empty-state"><p>Your progress appears here after your first update.</p></section>{history}</main></>;
  const rules = record(published.rules);
  const activeMarkers = markerOrder.filter(marker => Array.isArray(rules.activeMarkers) && rules.activeMarkers.includes(marker));
  const healthShare = typeof rules.healthShare === "string" ? rules.healthShare : "70";
  const selected = isMarkerKey(params.marker) && activeMarkers.includes(params.marker) ? params.marker : "overall";
  const [verifiedIds, graphData] = await Promise.all([verifiedMeasurementIds(scoredMeasurementIds(snapshot.trace)), participantGraphData(scope.groupId, scope.participantId)]);
  const verified = verifiedMarkers(snapshot.trace, verifiedIds).verified;
  const now = new Date();
  const picker = <nav className="marker-picker" aria-label="Choose a marker">
    <Link href="/progress" aria-current={selected === "overall" ? "page" : undefined} scroll={false}>Overall</Link>
    {activeMarkers.map(marker => <Link key={marker} href={`/progress?marker=${marker}`} aria-current={selected === marker ? "page" : undefined} scroll={false}>{graphLabels[marker]}</Link>)}
  </nav>;

  if (selected === "overall") {
    const graph = buildScoreGraph({ updates: graphData.updates, range, now });
    const first = graph.points[0]; const latest = graph.points.at(-1);
    const change = first && latest ? latest.score - first.score : null;
    return <><AppBar active="progress" title="Progress" /><main className="settings-shell dashboard-shell">{picker}
      <header className="progress-hero" style={{ "--glow": "var(--glow-tone)" } as CSSProperties}><span className="glow" aria-hidden="true" /><div><p className="lead">{published.seasonName}, updated {published.publishedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p><h1>Overall score</h1><p className="meta">{first ? `Your score after each update, since ${new Date(`${first.date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}.` : "Your score after each update."}</p></div></header>
      <section className="chart-card" aria-label="Overall score over time"><RangeSelector current={range} href="/progress" />
        {graph.points.length === 0 ? <p className="empty-state">No scored updates in this range yet. Your score appears here after each update.</p> : <Plot from={graph.points[0]!.date} to={graph.to} baseline={null} label="Overall score over time" points={graph.points.map(point => ({ date: point.date, value: point.score, counted: true, key: point.date }))} />}
      </section>
      {first && latest && <div className="stat-tiles"><div><span>First</span><strong>{displayScore(String(first.score))}</strong></div><div><span>Now</span><strong>{displayScore(String(latest.score))}</strong></div><div className="is-dark"><span>Change</span><strong>{change! > 0 ? "+" : change! < 0 ? "−" : ""}{displayScore(String(Math.abs(change!)))}</strong></div></div>}
      <h2 className="section-title">Your markers</h2>
      <ul className="list-card">{activeMarkers.map(marker => <li key={marker}><Link className="list-row marker-row" href={`/progress?marker=${marker}`}><span className="reading-art" aria-hidden="true"><MarkerArt name={marker} size={30} /></span><span className="reading-copy"><strong>{markerLabels[marker]}</strong><small>{verified.includes(marker) ? "Verified" : "Self-reported"}</small></span><Icon name="chevron-right" size={18} /></Link></li>)}</ul>
      {history}
    </main></>;
  }

  const marker = selected;
  const graph = buildMarkerGraphs({ readings: graphData.readings, trace: snapshot.trace, activeMarkers: [marker], range, now })[0]!;
  const block = buildProgressBlocks({ trace: snapshot.trace, activeMarkers: [marker] })[0]!;
  const available = pointsAvailable({ trace: snapshot.trace, marker, healthShare });
  const tone = markerTone[marker];
  const unit = graph.unit;
  const readings = [...graph.points].reverse();
  return <><AppBar active="progress" title="Progress" /><main className="settings-shell dashboard-shell">{picker}
    <header className="progress-hero" style={{ "--glow": tone.a } as CSSProperties}><span className="glow" aria-hidden="true" />
      <div><p className="lead">Season start to today</p><h1>{markerLabels[marker]}</h1><p className="meta">{!block.counted ? "Not counted yet. It needs readings at the start and the end of the season." : available !== null ? `${displayScore(available)} more overall points available.` : "Full points. Holding steady keeps them."}</p></div>
      <MarkerArt name={marker} size={76} />
    </header>
    <section className="chart-card" aria-label={`${graphLabels[marker]} readings over time`}>
      <RangeSelector current={range} href="/progress" query={`marker=${marker}`} />
      {graph.points.length === 0 ? <p className="empty-state">No {graphLabels[marker]} readings in this range. <Link href={logReadingHref(marker)}>Log a reading</Link></p>
        : <><Plot from={graph.from} to={graph.to} baseline={graph.baseline} color={tone.a} label={`${graphLabels[marker]} readings over time`} points={graph.points.map(point => ({ ...point, key: point.id }))} />
          {graph.points.some(point => !point.counted) && <p className="quiet graph-legend"><span className="legend-dot" />counted <span className="legend-dot not-counted" />no longer counted</p>}</>}
    </section>
    <div className="stat-tiles">
      <div><span>Start</span><strong>{withUnit(block.baselineReading, block.unit)}</strong></div>
      <div><span>Now</span><strong>{withUnit(block.currentReading, block.unit)}</strong></div>
      <div className="is-dark"><span>Change</span><strong>{block.change ?? "—"}</strong>{block.percentChange && <small>{block.percentChange}</small>}</div>
    </div>
    <section className="explain-card">
      {block.healthPoints !== null ? <p><strong>{signedPoints(block.healthPoints)} health points</strong> earned here this season.{block.baselineScore !== null && block.currentScore !== null && <> Score {displayScore(block.baselineScore)} to {displayScore(block.currentScore)}.</>}</p> : <p>Health points for this marker appear once it has readings at the start and now.</p>}
      <p>{verified.includes(marker) ? "Backed by an import or a report, so it shows as verified." : "Self-reported. Attach a report to a reading to mark it verified."}</p>
    </section>
    <h2 className="section-title">Every reading</h2>
    {readings.length === 0 ? <p className="empty-state">No readings in this range.</p> : <ul className="list-card readings-list">{readings.map(point => <li className="list-row" key={point.id}><span><strong>{withUnit(tidy(point.value), unit)}</strong><small>{shortDate(point.date)}</small></span>{point.counted ? (verifiedIds.has(point.id) ? <span className="verified-tag is-verified"><Icon name="verified" size={15} />Verified</span> : <span className="chip plain">Counted</span>) : <span className="chip plain">Not counted</span>}</li>)}</ul>}
    <p className="quiet" style={{ marginTop: "1rem", textAlign: "center" }}>Past readings can&apos;t be edited. Spot a mistake? <Link href="/disputes">Request a correction</Link>.</p>
  </main></>;
}
