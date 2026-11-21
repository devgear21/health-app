import Link from "next/link";

import { graphRangeLabels, graphRanges, type GraphRange, type MarkerGraph, type ScoreGraph } from "@/domain/dashboard/progress";
import type { MarkerKey } from "@/domain/policies/config";

import { markerStyle } from "./marker-style";

const markerLabels: Record<MarkerKey, string> = { vo2: "VO₂ max", waist_height: "Waist", hba1c: "HbA1c", resting_heart_rate: "Resting heart rate", body_fat: "Body fat", sleep: "Sleep" };

const width = 320;
const height = 140;
const pad = { top: 12, right: 12, bottom: 22, left: 36 };
const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
const shortDate = (date: string) => new Date(time(date)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const tidy = (value: number) => (Math.round(value * 10) / 10).toString();

type Point = { date: string; value: number; counted: boolean; key: string };

/** A plain SVG line graph: counted points filled and joined, points that no longer count left hollow, and an optional baseline line. */
function Plot({ from, to, points, baseline, label }: { from: string; to: string; points: Point[]; baseline: number | null; label: string }) {
  const values = [...points.map((point) => point.value), ...(baseline === null ? [] : [baseline])];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = high === low ? Math.max(Math.abs(high) * 0.05, 1) : (high - low) * 0.1;
  const [min, max] = [low - margin, high + margin];
  const [start, end] = [time(from), Math.max(time(to), time(from) + 86_400_000)];
  const x = (date: string) => pad.left + ((time(date) - start) / (end - start)) * (width - pad.left - pad.right);
  const y = (value: number) => pad.top + (1 - (value - min) / (max - min)) * (height - pad.top - pad.bottom);
  const counted = points.filter((point) => point.counted);
  const line = (rows: Point[]) => rows.map((point, index) => `${index ? "L" : "M"}${x(point.date).toFixed(1)},${y(point.value).toFixed(1)}`).join(" ");
  return <svg className="line-graph" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
    <line className="axis" x1={pad.left} x2={width - pad.right} y1={height - pad.bottom} y2={height - pad.bottom}/>
    <text className="tick" x={pad.left - 6} y={y(high) + 4} textAnchor="end">{tidy(high)}</text>
    {high !== low && <text className="tick" x={pad.left - 6} y={y(low) + 4} textAnchor="end">{tidy(low)}</text>}
    <text className="tick" x={pad.left} y={height - 6}>{shortDate(from)}</text>
    <text className="tick" x={width - pad.right} y={height - 6} textAnchor="end">{shortDate(to)}</text>
    {baseline !== null && <><line className="baseline" x1={pad.left} x2={width - pad.right} y1={y(baseline)} y2={y(baseline)}/><text className="tick baseline-label" x={width - pad.right} y={y(baseline) - 4} textAnchor="end">baseline</text></>}
    {points.length > 1 && <path className="trend all" d={line(points)}/>}
    {counted.length > 1 && <path className="trend" d={line(counted)}/>}
    {points.map((point) => <circle key={point.key} className={point.counted ? "dot" : "dot not-counted"} cx={x(point.date)} cy={y(point.value)} r={3.5}><title>{`${shortDate(point.date)}: ${tidy(point.value)}${point.counted ? "" : " (not counted)"}`}</title></circle>)}
  </svg>;
}

/** Links to the same page with a different `?range=`. */
export function RangeSelector({ current, href }: { current: GraphRange; href: string }) {
  return <nav className="range-selector" aria-label="Graph range">{graphRanges.map((range) => <Link key={range} href={`${href}?range=${range}`} aria-current={range === current ? "page" : undefined} scroll={false}>{graphRangeLabels[range]}</Link>)}</nav>;
}

export function ScoreGraphCard({ graph }: { graph: ScoreGraph }) {
  return <article className="panel graph-card">
    <div className="section-heading"><h2>Overall score</h2></div>
    {graph.points.length === 0
      ? <p className="empty-state">No scored updates in this range yet. Your score appears here after each daily update.</p>
      : <Plot from={graph.from} to={graph.to} baseline={null} label="Overall score over time" points={graph.points.map((point) => ({ date: point.date, value: point.score, counted: true, key: point.date }))}/>}
  </article>;
}

export function MarkerGraphs({ graphs, own }: { graphs: MarkerGraph[]; own: boolean }) {
  return <div className="graph-grid">{graphs.map((graph) => <article className="panel graph-card" key={graph.marker}>
    <header className={`graph-heading ${markerStyle[graph.marker].field}`}><h3>{markerLabels[graph.marker]}</h3>{graph.unit && <small>{graph.unit}</small>}</header>
    {graph.points.length === 0
      ? <p className="empty-state">No {markerLabels[graph.marker]} readings in this range.{own && <> <Link href="/measurements/new">Add a reading</Link></>}</p>
      : <>
        <Plot from={graph.from} to={graph.to} baseline={graph.baseline} label={`${markerLabels[graph.marker]} readings over time`} points={graph.points.map((point) => ({ ...point, key: point.id }))}/>
        {graph.points.some((point) => !point.counted) && <p className="quiet graph-legend"><span className="legend-dot"/>counted <span className="legend-dot not-counted"/>no longer counted</p>}
      </>}
  </article>)}</div>;
}
