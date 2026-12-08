const pillars = {
  spiral: { file: "pillar-demand-spiral", width: 150, height: 150, glow: "g1", motion: "stage-spiral" },
  grid: { file: "pillar-capacity-grid", width: 96, height: 96, glow: "g2", motion: "stage-breathe" },
  triangle: { file: "pillar-systems-triangle", width: 112, height: 97.82, glow: "g3", motion: "stage-breathe" },
} as const;

/**
 * One of the sign-in stage's illustrations on its own, floating in its soft colour glow. Decorative; used to give the
 * quieter single-card screens (password reset, invitations, not found) the same dimensional feel as sign-in.
 */
export function PillarArt({ name, size = 168 }: { name: keyof typeof pillars; size?: number }) {
  const pillar = pillars[name];
  const scale = 120 / Math.max(pillar.width, pillar.height);
  const width = pillar.width * scale, height = pillar.height * scale;
  return <div className="pillar-art" style={{ width: size, height: size }} aria-hidden="true">
    <svg viewBox="0 0 200 200" width={size} height={size} overflow="visible">
      <defs><filter id={`pillar-blur-${name}`} x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="18" /></filter></defs>
      <ellipse className={`stage-glow ${pillar.glow}`} cx="100" cy="104" rx="78" ry="70" filter={`url(#pillar-blur-${name})`} />
      <g className={pillar.motion}>
        <image className="art-light" href={`/art/${pillar.file}.svg`} x={100 - width / 2} y={100 - height / 2} width={width} height={height} />
        <image className="art-dark" href={`/art/${pillar.file}-dark.svg`} x={100 - width / 2} y={100 - height / 2} width={width} height={height} />
      </g>
    </svg>
  </div>;
}
