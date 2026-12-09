import Link from "next/link";
import type { CSSProperties } from "react";

import { graphRangeLabels, graphRanges, type GraphRange, type MarkerGraph, type ScoreGraph } from "@/domain/dashboard/progress";

import { MarkerArt, markerTone } from "./marker-art";
import { graphLabels } from "@/domain/policies/markers";
import { DAY_MS } from "@/domain/dates";


const width = 320;
const height = 150;
const pad = { top: 14, right: 14, bottom: 24, left: 30 };
const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
const shortDate = (date: string) => new Date(time(date)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const tidy = (value: number) => (Math.round(value * 10) / 10).toString();

type Point = { date: string; value: number; counted: boolean; key: string };

/** A plain SVG line graph: counted points joined over a soft fill, points that no longer count left hollow and grey, and an optional baseline line. */
export function Plot({ from, to, points, baseline, label, color }: { from: string; to: string; points: Point[]; baseline: number | null; label: string; color?: string }) {
  const values = [...points.map((point) => point.value), ...(baseline === null ? [] : [baseline])];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = high === low ? Math.max(Math.abs(high) * 0.05, 1) : (high - low) * 0.15;
  const [min, max] = [low - margin, high + margin];
  const [start, end] = [time(from), Math.max(time(to), time(from) + DAY_MS)];
  const x = (date: string) => pad.left + ((time(date) - start) / (end - start)) * (width - pad.left - pad.right);
  const y = (value: number) => pad.top + (1 - (value - min) / (max - min)) * (height - pad.top - pad.bottom);
  const counted = points.filter((point) => point.counted);
  const line = (rows: Point[]) => rows.map((point, index) => `${index ? "L" : "M"}${x(point.date).toFixed(1)},${y(point.value).toFixed(1)}`).join(" ");
  const floor = height - pad.bottom;
  const area = counted.length > 1 ? `${line(counted)} L${x(counted.at(-1)!.date).toFixed(1)},${floor} L${x(counted[0]!.date).toFixed(1)},${floor} Z` : null;
  const last = counted.at(-1);
  const gridValues = high === low ? [high] : [high, (high + low) / 2, low];
  // Enough decimals that neighbouring gridlines read differently (5.3 / 5.25 / 5.2, not 5.3 / 5.3 / 5.2), and no more.
  const decimals = high === low ? 1 : Math.min(3, Math.max(0, Math.ceil(-Math.log10((high - low) / 2))));
  const tick = (value: number) => Number(value.toFixed(decimals)).toString();
  return <svg className="line-graph" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} style={color ? { "--line-color": color } as CSSProperties : undefined}>
    {gridValues.map((value) => <g key={value}><line className="axis" x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} /><text className="tick" x={pad.left - 6} y={y(value) + 3.5} textAnchor="end">{tick(value)}</text></g>)}
    <text className="tick" x={pad.left} y={height - 6}>{shortDate(from)}</text>
    <text className="tick" x={width - pad.right} y={height - 6} textAnchor="end">{shortDate(to)}</text>
    {baseline !== null && <><line className="baseline" x1={pad.left} x2={width - pad.right} y1={y(baseline)} y2={y(baseline)} /><text className="tick baseline-label" x={width - pad.right} y={y(baseline) - 4} textAnchor="end">baseline</text></>}
    {area && <path className="area" d={area} />}
    {points.length > 1 && <path className="trend all" d={line(points)} />}
    {counted.length > 1 && <path className="trend" d={line(counted)} />}
    {points.map((point) => <circle key={point.key} className={`dot${point.counted ? "" : " not-counted"}${point === last ? " is-last" : ""}`} cx={x(point.date)} cy={y(point.value)} r={point === last ? 6 : 3.5}><title>{`${shortDate(point.date)}: ${tidy(point.value)}${point.counted ? "" : " (not counted)"}`}</title></circle>)}
  </svg>;
}

/** Links to the same page with a different `?range=`, keeping any other query (such as the chosen marker). */
export function RangeSelector({ current, href, query }: { current: GraphRange; href: string; query?: string }) {
  return <nav className="range-selector" aria-label="Graph range">{graphRanges.map((range) => <Link key={range} href={`${href}?${query ? `${query}&` : ""}range=${range}`} aria-current={range === current ? "page" : undefined} scroll={false}>{graphRangeLabels[range]}</Link>)}</nav>;
}

export function ScoreGraphCard({ graph }: { graph: ScoreGraph }) {
  return <article className="panel graph-card">
    <div className="section-heading"><h2>Overall score</h2></div>
    {graph.points.length === 0
      ? <p className="empty-state">No scored updates in this range yet. Your score appears here after each daily update.</p>
      : <Plot from={graph.from} to={graph.to} baseline={null} label="Overall score over time" points={graph.points.map((point) => ({ date: point.date, value: point.score, counted: true, key: point.date }))} />}
  </article>;
}

export function MarkerGraphs({ graphs, own }: { graphs: MarkerGraph[]; own: boolean }) {
  return <div className="graph-grid">{graphs.map((graph) => <article className="panel graph-card" key={graph.marker}>
    <header className="graph-heading"><MarkerArt name={graph.marker} size={32} /><h3>{graphLabels[graph.marker]}</h3>{graph.unit && <small>{graph.unit}</small>}</header>
    {graph.points.length === 0
      ? <p className="empty-state">No {graphLabels[graph.marker]} readings in this range.{own && <> <Link href="/measurements/new">Log a reading</Link></>}</p>
      : <>
        <Plot from={graph.from} to={graph.to} baseline={graph.baseline} color={markerTone[graph.marker].a} label={`${graphLabels[graph.marker]} readings over time`} points={graph.points.map((point) => ({ ...point, key: point.id }))} />
        {graph.points.some((point) => !point.counted) && <p className="quiet graph-legend"><span className="legend-dot" />counted <span className="legend-dot not-counted" />no longer counted</p>}
      </>}
  </article>)}</div>;
}
