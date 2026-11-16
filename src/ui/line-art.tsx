export type LineArtKind = "waves" | "arcs" | "rings" | "dome" | "orbit" | "fan";

const W = 200;
const H = 120;

function waves(): { d: string[]; dot: [number, number] } {
  // A bundle of sine curves that share both end points, as if one reading were being traced several times.
  const lines = [1, 1.5, 2, 2.5, 3].map((cycles, index) => {
    const amplitude = 40 - index * 6;
    const points = Array.from({ length: 81 }, (_, step) => {
      const t = step / 80;
      const envelope = Math.sin(Math.PI * t) ** 0.6;
      return `${(8 + t * (W - 16)).toFixed(1)},${(H / 2 - Math.sin(t * Math.PI * 2 * cycles) * amplitude * envelope).toFixed(1)}`;
    });
    return `M${points.join("L")}`;
  });
  return { d: [...lines, `M0,${H / 2}H${W}`], dot: [150, 22] };
}

function arcs(): { d: string[]; dot: [number, number] } {
  const d = [44, 62, 80, 98].map(radius => `M150,${H}C${150 - radius * 0.5},${H - radius * 0.55} ${150 - radius * 0.2},${H - radius * 1.15} ${150 + radius * 0.6},${H - radius * 1.1}`);
  return { d, dot: [150, H - 2] };
}

function rings(): { d: string[]; dot: [number, number] } {
  const d = [0, 1, 2, 3, 4, 5].map(index => {
    const cy = 30 + index * 13;
    const rx = 34 + Math.sin((index / 5) * Math.PI) * 26;
    return `M${130 - rx},${cy}a${rx},${rx * 0.26} 0 1 0 ${rx * 2},0a${rx},${rx * 0.26} 0 1 0 ${-rx * 2},0`;
  });
  return { d: [...d, "M130,14V108"], dot: [130, 14] };
}

function dome(): { d: string[]; dot: [number, number] } {
  const d = [1, 0.72, 0.44, 0.16].map(scale => `M${128 - 54 * scale},${H}C${128 - 54 * scale},${H - 96} ${128 + 54 * scale},${H - 96} ${128 + 54 * scale},${H}`);
  const bands = [26, 48, 70].map(rise => { const half = 54 * Math.sqrt(1 - (rise / 76) ** 2); return `M${128 - half},${H - rise}q${half},${10} ${half * 2},0`; });
  return { d: [...d, ...bands], dot: [128, H - 73] };
}

function orbit(): { d: string[]; dot: [number, number] } {
  const d = [20, 34, 48, 62, 76].map(radius => `M${140 - radius},62a${radius},${radius} 0 1 0 ${radius * 2},0a${radius},${radius} 0 1 0 ${-radius * 2},0`);
  return { d, dot: [140 + 48 * Math.cos(-0.9), 62 + 48 * Math.sin(-0.9)] };
}

function fan(): { d: string[]; dot: [number, number] } {
  const d = Array.from({ length: 9 }, (_, index) => { const angle = -Math.PI * (0.08 + index * 0.105); return `M120,${H}L${(120 + Math.cos(angle) * 96).toFixed(1)},${(H + Math.sin(angle) * 96).toFixed(1)}`; });
  return { d: [...d, `M24,${H}a96,96 0 0 1 192,0`], dot: [120 + Math.cos(-Math.PI * 0.395) * 96, H + Math.sin(-Math.PI * 0.395) * 96] };
}

const build: Record<LineArtKind, () => { d: string[]; dot: [number, number] }> = { waves, arcs, rings, dome, orbit, fan };

/** Hairline white drawing that sits behind the content of a coloured field. Decoration only, hidden from assistive tech. */
export function LineArt({ kind }: { kind: LineArtKind }) {
  const { d, dot } = build[kind]();
  return <svg className="line-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMid meet" fill="none" aria-hidden="true">
    {d.map((path, index) => <path key={index} d={path} stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
    <circle className="line-art-dot" cx={dot[0].toFixed(1)} cy={dot[1].toFixed(1)} r="4.5" />
  </svg>;
}
