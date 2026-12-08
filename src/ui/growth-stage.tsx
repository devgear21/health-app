"use client";

import { useEffect, useRef } from "react";

type Point = readonly [number, number];
type Segment =
  | { kind: "ride"; from: number; to: number; dur: number }
  | { kind: "roll"; p0: Point; p1: Point; dur: number }
  | { kind: "hop"; p0: Point; p1: Point; peak: number; t1: number; dur: number };

const GRAVITY = 900;

const rotate = (x: number, y: number, deg: number, cx: number, cy: number): Point => {
  const a = deg * Math.PI / 180;
  return [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)];
};

/** One cell on the top row of the tilted grid: where the ball lands, and the square that lights up under it. */
const cell = (column: number) => {
  const pitch = 11.2405, side = 6.076, start = -48 + (96 - (8 * pitch + side)) / 2;
  const lx = start + column * pitch + side / 2, ly = start;
  return { top: rotate(lx, ly - 6, 11, 27.96, 288.28), rect: rotate(lx - side / 2, ly, 11, 27.96, 288.28) };
};

const ring = (deg: number): Point => [281 + 61 * Math.cos(deg * Math.PI / 180), 275 + 61 * Math.sin(deg * Math.PI / 180)];

const hop = (p0: Point, p1: Point, peak: number): Segment => {
  const up = Math.max(1, p0[1] - peak), down = Math.max(1, p1[1] - peak);
  const t1 = Math.sqrt(2 * up / GRAVITY), t2 = Math.sqrt(2 * down / GRAVITY);
  return { kind: "hop", p0, p1, peak, t1, dur: t1 + t2 };
};

/**
 * The sign-in illustration: three soft colour glows, a turning spiral, a breathing grid and a triangle, with a yellow
 * ball that rides the spiral, hops across the grid lighting a cell at each landing, climbs the triangle and rolls home.
 * Decorative. A device that asks for reduced motion sees the ball resting on the spiral.
 */
export function GrowthStage() {
  const ball = useRef<SVGCircleElement>(null);
  const halo = useRef<SVGCircleElement>(null);
  const lit = useRef<SVGRectElement>(null);
  const ripple = useRef<SVGCircleElement>(null);

  useEffect(() => {
    const b = ball.current, g = halo.current, l = lit.current, r = ripple.current;
    if (!b || !g || !l || !r) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const el of [b, g]) { el.setAttribute("cx", "281"); el.setAttribute("cy", "214"); el.setAttribute("opacity", "1"); }
      return;
    }
    const c2 = cell(2), c4 = cell(4), c6 = cell(6);
    const apex = rotate(0, -45.88 - 6, 9, 165.66, 391.07), right = rotate(52.97 * 0.5, -6, 9, 165.66, 391.07);
    const segments: Segment[] = [
      { kind: "ride", from: -120, to: 180, dur: 2.1 },
      hop(ring(180), c2.top, 200), hop(c2.top, c4.top, c2.top[1] - 22), hop(c4.top, c6.top, c4.top[1] - 13),
      hop(c6.top, apex, apex[1] - 30), hop(apex, apex, apex[1] - 7), { kind: "roll", p0: apex, p1: right, dur: 0.45 },
      hop(right, ring(-120), 195),
    ];
    const lights = [null, c2, c4, c6, null, null, null, null];
    const total = segments.reduce((sum, s) => sum + s.dur, 0);
    let start: number | null = null, last = -1, litAt = 0, impact: { at: number; x: number; y: number } | null = null, frame = 0;
    let x = 0, y = 0;

    const step = (now: number) => {
      start ??= now;
      const t = (now - start) / 1000 - 0.55;
      if (t >= 0) {
        const fade = Math.min(1, t / 0.18);
        let within = t % total, i = 0;
        while (within > segments[i]!.dur) { within -= segments[i]!.dur; i++; }
        const s = segments[i]!;
        if (i !== last) {
          if (last >= 0) {
            impact = { at: now, x, y };
            const light = lights[i];
            if (light) { l.setAttribute("x", String(light.rect[0])); l.setAttribute("y", String(light.rect[1])); l.setAttribute("transform", `rotate(11 ${light.rect[0]} ${light.rect[1]})`); litAt = now; }
          }
          last = i;
        }
        if (s.kind === "ride") { const f = within / s.dur; [x, y] = ring(s.from + (s.to - s.from) * (0.3 * f + 0.7 * f * f)); }
        else if (s.kind === "roll") { const f = (within / s.dur) ** 2; x = s.p0[0] + (s.p1[0] - s.p0[0]) * f; y = s.p0[1] + (s.p1[1] - s.p0[1]) * f; }
        else {
          const f = within / s.dur;
          x = s.p0[0] + (s.p1[0] - s.p0[0]) * f;
          y = within < s.t1 ? s.p0[1] - (s.p0[1] - s.peak) * (1 - ((s.t1 - within) / s.t1) ** 2) : s.peak + 0.5 * GRAVITY * (within - s.t1) ** 2;
        }
        for (const el of [b, g]) { el.setAttribute("cx", String(x)); el.setAttribute("cy", String(y)); }
        b.setAttribute("opacity", String(fade)); g.setAttribute("opacity", String(0.9 * fade));
        if (litAt) l.setAttribute("opacity", String(0.95 * Math.exp(-1.25 * (now - litAt) / 1000)));
        if (impact) {
          const a = (now - impact.at) / 1000;
          if (a < 0.75) { const f = 1 - (1 - a / 0.75) ** 2; r.setAttribute("cx", String(impact.x)); r.setAttribute("cy", String(impact.y + 6)); r.setAttribute("r", String(6 + 20 * f)); r.setAttribute("opacity", String(0.6 * (1 - f))); }
          else r.setAttribute("opacity", "0");
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);

  const art = (name: string, cx: number, cy: number, width: number, height: number, deg: number, motion?: string) =>
    <g transform={`translate(${cx} ${cy}) rotate(${deg})`}><g className={motion}>
      <image className="art-light" href={`/art/${name}.svg`} x={-width / 2} y={-height / 2} width={width} height={height} />
      <image className="art-dark" href={`/art/${name}-dark.svg`} x={-width / 2} y={-height / 2} width={width} height={height} />
    </g></g>;

  return <div className="stage" aria-hidden="true">
    <svg viewBox="0 156 360 350" preserveAspectRatio="xMidYMid meet">
      <defs>
        <filter id="stage-b35" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="17" /></filter>
        <filter id="stage-b30" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="15" /></filter>
        <filter id="stage-bg"><feGaussianBlur stdDeviation="3.5" /></filter>
      </defs>
      <ellipse className="stage-glow g1" cx="285" cy="275" rx="105" ry="95" filter="url(#stage-b35)" />
      <ellipse className="stage-glow g2" cx="25" cy="280" rx="75" ry="70" filter="url(#stage-b30)" />
      <ellipse className="stage-glow g3" cx="175" cy="380" rx="85" ry="70" filter="url(#stage-b30)" />
      {art("pillar-demand-spiral", 281, 275, 150, 150, 0, "stage-spiral")}
      {art("pillar-capacity-grid", 27.96, 288.28, 96, 96, 11, "stage-breathe")}
      {art("pillar-systems-triangle", 165.66, 391.07, 112, 97.82, 9)}
      <rect ref={lit} width="6.076" height="6.076" fill="#f9d828" opacity="0" />
      <circle ref={ripple} r="6" fill="none" stroke="#f9d828" strokeWidth="1.4" opacity="0" />
      <circle ref={halo} r="9" fill="#f9d828" opacity="0" filter="url(#stage-bg)" />
      <circle ref={ball} r="6" fill="#f9d828" opacity="0" />
    </svg>
  </div>;
}
