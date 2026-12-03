import { useId, type CSSProperties, type ReactNode } from "react";

import type { MarkerKey } from "@/domain/policies/config";

type Tone = { tint: string; a: string; b: string; ink: string };

const tones = {
  blue: { tint: "#d5deff", a: "#5b7cf0", b: "#9c86ff", ink: "#3550c9" },
  coral: { tint: "#ffdad3", a: "#f2766b", b: "#f0a06b", ink: "#c9463c" },
  mint: { tint: "#cff1df", a: "#2fb37a", b: "#47cfe0", ink: "#1d8a5b" },
  sun: { tint: "#ffe9bd", a: "#f5a23d", b: "#ff7a59", ink: "#c2731b" },
  lilac: { tint: "#e9deff", a: "#9a6bf0", b: "#7d8cf0", ink: "#7246c9" },
  aqua: { tint: "#cff2f5", a: "#22afc0", b: "#6c8df5", ink: "#13808d" },
} satisfies Record<string, Tone>;

export type ArtName = MarkerKey | "body_weight";

/** Each marker keeps one tone everywhere it appears: its illustration, its chart line and its header glow. */
export const markerTone: Record<ArtName, Tone> = {
  vo2: tones.sun,
  waist_height: tones.lilac,
  hba1c: tones.aqua,
  resting_heart_rate: tones.coral,
  body_fat: tones.mint,
  sleep: tones.blue,
  body_weight: tones.blue,
};

/** A thin line glyph for each marker (lungs, a measure, a drop, a heart with a trace, a body-composition scale, a moon, a weight) on a glass disc washed in the marker's tone. Decorative unless labelled. */
const glyphs: Record<ArtName, ReactNode> = {
  vo2: <>
    <path d="M12 3.5v7.5M12 11l-2.4 2.4M12 11l2.4 2.4" />
    <path d="M9.6 8.2C7 8.4 4.6 12.3 4.6 16.2c0 2.4 1.5 3.6 3.5 3.1 1.5-.4 2-1.7 2-3.7V9.2c0-.6-.2-1-.5-1Z" />
    <path d="M14.4 8.2c2.6.2 5 4.1 5 8 0 2.4-1.5 3.6-3.5 3.1-1.5-.4-2-1.7-2-3.7V9.2c0-.6.2-1 .5-1Z" />
  </>,
  waist_height: <>
    <path d="M4 6.5h16M6.5 4.5l-2.5 2 2.5 2M17.5 4.5l2.5 2-2.5 2" />
    <rect x="3.5" y="11.5" width="17" height="7" rx="1.5" />
    <path d="M7 11.5v3M10.5 11.5v2M14 11.5v3M17.5 11.5v2" />
  </>,
  hba1c: <>
    <path d="M12 3.6S6.2 10 6.2 14.1a5.8 5.8 0 0 0 11.6 0C17.8 10 12 3.6 12 3.6Z" />
    <path d="M9.3 14.6a2.8 2.8 0 0 0 2.7 2.6" />
  </>,
  resting_heart_rate: <>
    <path d="M12 19.6s-7.6-4.6-7.6-10a4.2 4.2 0 0 1 7.6-2.5 4.2 4.2 0 0 1 7.6 2.5c0 5.4-7.6 10-7.6 10Z" />
    <path d="M7 12h2.6l1.3-2.4 2 4.6 1.3-2.2H17" />
  </>,
  body_fat: <>
    <rect x="4" y="4" width="16" height="16" rx="3.5" />
    <path d="M8.4 11a3.6 3.6 0 0 1 7.2 0" />
    <path d="M12 11l1.6-1.7" />
    <path d="M8.5 16h7" />
  </>,
  sleep: <>
    <path d="M19.4 14.6A7.6 7.6 0 1 1 9.4 4.6a6.1 6.1 0 0 0 10 10Z" />
    <path d="M16.5 4v3M15 5.5h3" />
  </>,
  body_weight: <>
    <path d="M9.2 8.2a2.8 2.8 0 0 1 5.6 0" />
    <path d="M7.4 8.2h9.2l2.1 11.3H5.3Z" />
    <path d="M10.5 14h3" />
  </>,
};

/** Colours come from CSS variables (`.marker-art` in globals.css) so the light theme can swap the pale glyph for the tone's ink and strengthen the wash. */
export function MarkerArt({ name, size = 72, label }: { name: ArtName; size?: number; label?: string }) {
  const id = useId().replace(/:/g, "");
  const tone = markerTone[name];
  const vars = { "--art-tint": tone.tint, "--art-ink": tone.ink, "--art-a": tone.a } as CSSProperties;
  return <svg className="marker-art" style={vars} viewBox="0 0 48 48" width={size} height={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <defs>
      <radialGradient id={`w${id}`} cx="30%" cy="22%" r="85%"><stop offset="0" style={{ stopColor: tone.a, stopOpacity: "var(--art-wash-0)" }} /><stop offset=".6" style={{ stopColor: tone.a, stopOpacity: "var(--art-wash-1)" }} /><stop offset="1" style={{ stopColor: tone.a, stopOpacity: "var(--art-wash-2)" }} /></radialGradient>
      <linearGradient id={`e${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--art-rim)", stopOpacity: "var(--art-rim-0)" }} /><stop offset="1" style={{ stopColor: "var(--art-rim)", stopOpacity: "var(--art-rim-1)" }} /></linearGradient>
    </defs>
    <circle cx="24" cy="24" r="23.25" style={{ fill: "var(--art-glass)" }} />
    <circle cx="24" cy="24" r="23.25" fill={`url(#w${id})`} stroke={`url(#e${id})`} strokeWidth=".75" />
    <g transform="translate(12 12)" fill="none" style={{ stroke: "var(--art-glyph)" }} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{glyphs[name]}</g>
  </svg>;
}
