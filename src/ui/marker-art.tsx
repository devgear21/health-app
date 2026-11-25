import { useId, type ReactNode } from "react";

import type { MarkerKey } from "@/domain/policies/config";

type Tone = { tint: string; a: string; b: string; ink: string };

const tones = {
  blue: { tint: "#d5deff", a: "#5b7cf0", b: "#9c86ff", ink: "#3550c9" },
  coral: { tint: "#ffdad3", a: "#f2766b", b: "#ff6fb0", ink: "#c9463c" },
  mint: { tint: "#cff1df", a: "#2fb37a", b: "#47cfe0", ink: "#1d8a5b" },
  sun: { tint: "#ffe9bd", a: "#f5a23d", b: "#ff7a59", ink: "#c2731b" },
  lilac: { tint: "#e9deff", a: "#9a6bf0", b: "#ff7dbe", ink: "#7246c9" },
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

/** A soft, lit object for each marker: lungs, a tape, a drop, a heart, a scale, a moon. Decorative unless labelled. */
export function MarkerArt({ name, size = 72, label }: { name: ArtName; size?: number; label?: string }) {
  const id = useId().replace(/:/g, "");
  const tone = markerTone[name];
  const body = `url(#b${id})`;
  const shade = `url(#d${id})`;
  const light = `url(#l${id})`;
  const gloss = (cx: number, cy: number, rx: number, ry: number, rotate = -20) => <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#fff" opacity=".55" filter={`url(#h${id})`} transform={`rotate(${rotate} ${cx} ${cy})`} />;
  const shapes: Record<ArtName, ReactNode> = {
    vo2: <g>
      <rect x="36.5" y="9" width="7" height="24" rx="3.5" fill={light} />
      <path d="M40 30 L32 38 M40 30 L48 38" stroke={tone.tint} strokeWidth="5" strokeLinecap="round" />
      <path d="M34 22 C22 22 12 36 11.5 52 C11 63 18 68 27 65.5 C33 64 35.5 58 35.5 49 L35.5 26 C35.5 23.5 35 22 34 22 Z" fill={body} />
      <path d="M46 22 C58 22 68 36 68.5 52 C69 63 62 68 53 65.5 C47 64 44.5 58 44.5 49 L44.5 26 C44.5 23.5 45 22 46 22 Z" fill={body} />
      <path d="M35.5 49 C35.5 58 33 64 27 65.5 C20 67.5 14 64.5 12 58 C17 62 25 61 29 55 Z" fill={shade} opacity=".7" />
      <path d="M44.5 49 C44.5 58 47 64 53 65.5 C60 67.5 66 64.5 68 58 C63 62 55 61 51 55 Z" fill={shade} opacity=".7" />
      {gloss(22, 36, 6, 10, 20)}{gloss(55, 34, 5, 9, -20)}
    </g>,
    waist_height: <g>
      <path d="M46 50 L74 50 Q76 50 76 52 L76 60 Q76 62 74 62 L46 62 Z" fill={light} />
      {[50, 55, 60, 65, 70].map((x) => <path key={x} d={`M${x} 50 V${x % 10 === 0 ? 56 : 54}`} stroke={tone.ink} strokeWidth="1.4" opacity=".6" />)}
      <circle cx="34" cy="40" r="25" fill={body} />
      <circle cx="34" cy="40" r="25" fill={shade} opacity=".55" mask={`url(#m${id})`} />
      <circle cx="34" cy="40" r="10.5" fill={shade} />
      <circle cx="34" cy="40" r="6" fill={light} />
      <rect x="52" y="55" width="7" height="9" rx="2" fill={shade} />
      {gloss(25, 27, 9, 5)}
    </g>,
    hba1c: <g>
      <path d="M40 8 C40 8 17 35 17 50 C17 63 27.5 72 40 72 C52.5 72 63 63 63 50 C63 35 40 8 40 8 Z" fill={body} />
      <path d="M63 50 C63 63 52.5 72 40 72 C30 72 22 66 19 58 C26 64 36 66 46 62 C55 58 60 52 62 44 C62.6 46 63 48 63 50 Z" fill={shade} opacity=".75" />
      {gloss(31, 44, 5, 11, 20)}
      <circle cx="30" cy="58" r="2.4" fill="#fff" opacity=".7" />
    </g>,
    resting_heart_rate: <g>
      <path d="M40 70 C30 62 12 50 12 32 C12 21 20 13 29.5 13 C34.5 13 38 15.5 40 19 C42 15.5 45.5 13 50.5 13 C60 13 68 21 68 32 C68 50 50 62 40 70 Z" fill={body} />
      <path d="M68 32 C68 50 50 62 40 70 C34 65 26 59 20 51 C30 57 44 57 54 49 C62 43 66 36 67.5 27 C67.8 28.6 68 30.3 68 32 Z" fill={shade} opacity=".7" />
      <path d="M18 40 H30 L34 31 L40 49 L45 36 L48 40 H62" stroke={tone.tint} strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {gloss(25, 24, 8, 4.5, -25)}
    </g>,
    body_fat: <g>
      <rect x="10" y="18" width="60" height="50" rx="16" fill={body} />
      <rect x="10" y="18" width="60" height="50" rx="16" fill={shade} opacity=".5" mask={`url(#m${id})`} />
      <rect x="27" y="25" width="26" height="12" rx="5" fill="#1b1b1f" />
      <path d="M32 31 h4 M38 31 h4 M44 31 h4" stroke={tone.tint} strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="29" cy="53" rx="8" ry="10" fill={light} opacity=".85" />
      <ellipse cx="51" cy="53" rx="8" ry="10" fill={light} opacity=".85" />
      {gloss(22, 24, 9, 3.5, -10)}
    </g>,
    sleep: <g>
      <path d="M50 12 C34 12 20 26 20 42 C20 58 33 70 49 70 C60 70 69 64 73 55 C69 57 65 58 60 58 C46 58 35 47 35 33 C35 24 40 16 50 12 Z" fill={body} />
      <path d="M73 55 C69 64 60 70 49 70 C36 70 25 62 21.5 50 C28 58 40 62 52 60 C60 59 67 57 73 55 Z" fill={shade} opacity=".7" />
      <path d="M60 18 L62.5 24 L69 24.5 L64 28.5 L65.5 35 L60 31.5 L54.5 35 L56 28.5 L51 24.5 L57.5 24 Z" fill={light} />
      {gloss(28, 34, 4.5, 10, 15)}
    </g>,
    body_weight: <g>
      <path d="M27 30 C27 14 53 14 53 30" stroke={body} strokeWidth="8" fill="none" strokeLinecap="round" />
      <circle cx="40" cy="48" r="22" fill={body} />
      <circle cx="40" cy="48" r="22" fill={shade} opacity=".55" mask={`url(#m${id})`} />
      <rect x="33" y="44" width="14" height="9" rx="3" fill={light} opacity=".9" />
      {gloss(31, 38, 8, 4)}
    </g>,
  };
  return <svg className="marker-art" viewBox="0 0 80 84" width={size} height={size * 1.05} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <defs>
      <linearGradient id={`b${id}`} x1=".15" y1=".05" x2=".85" y2=".95"><stop offset="0" stopColor={tone.b} /><stop offset=".55" stopColor={tone.a} /><stop offset="1" stopColor={tone.ink} /></linearGradient>
      <linearGradient id={`d${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={tone.ink} stopOpacity=".2" /><stop offset="1" stopColor={tone.ink} /></linearGradient>
      <linearGradient id={`l${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor={tone.tint} /></linearGradient>
      <radialGradient id={`r${id}`} cx="70%" cy="75%" r="60%"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#000" /></radialGradient>
      <mask id={`m${id}`}><rect width="80" height="84" fill={`url(#r${id})`} /></mask>
      <filter id={`h${id}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" /></filter>
      <filter id={`s${id}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6" /></filter>
      <filter id={`g${id}`} x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="5" /><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .28 0" /><feComposite in2="SourceGraphic" operator="in" /></filter>
    </defs>
    <ellipse cx="40" cy="78" rx="24" ry="4" fill={tone.ink} opacity=".28" filter={`url(#s${id})`} />
    <g>{shapes[name]}</g>
    <g filter={`url(#g${id})`} opacity=".9">{shapes[name]}</g>
  </svg>;
}
