/** Drawn, softly blurred head-and-shoulders portraits. Illustration only: used where no real member may be shown. */

type Hair = "short" | "buzz" | "long" | "bun" | "curly" | "cap";
export type PortraitSpec = { skin: 0 | 1 | 2 | 3 | 4; hair: Hair; hairColor: string; top: string; bg: [string, string] };

const skins = [["#f6d7c3", "#e7b79c", "#c98f72"], ["#ebc3a0", "#d29e78", "#ae7754"], ["#d4a27c", "#b47c57", "#8c5a3c"], ["#a9714d", "#8a5636", "#663c24"], ["#7a4c32", "#5e3823", "#432516"]] as const;

function hairPath(hair: Hair, color: string): string {
  switch (hair) {
    case "short": return `<path d="M39 52 C37 31 49 23 61 24 C75 24 84 33 81 52 C78 42 71 37 60 37 C49 37 42 42 39 52 Z" fill="${color}"/>`;
    case "buzz": return `<path d="M41 49 C40 33 50 27 60 27 C71 27 80 33 79 49 C76 41 69 36 60 36 C51 36 44 41 41 49 Z" fill="${color}" opacity=".75"/>`;
    case "long": return `<path d="M37 54 C35 28 49 21 60 21 C73 21 86 28 83 54 L86 92 C79 90 77 74 77 58 C73 43 67 38 60 38 C53 38 46 43 43 58 C43 74 41 90 34 92 Z" fill="${color}"/>`;
    case "bun": return `<circle cx="60" cy="22" r="9" fill="${color}"/><path d="M40 51 C38 31 49 25 60 25 C72 25 82 31 80 51 C77 41 70 36 60 36 C50 36 43 41 40 51 Z" fill="${color}"/>`;
    case "curly": return [[44, 36], [52, 30], [60, 28], [68, 30], [76, 36], [40, 45], [80, 45], [48, 33], [72, 33]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.5" fill="${color}"/>`).join("");
    case "cap": return `<path d="M39 46 C39 28 50 23 60 23 C71 23 81 28 81 46 Z" fill="${color}"/><path d="M38 45 C50 41 70 41 82 45 L92 50 C80 48 52 47 38 49 Z" fill="${color}"/>`;
  }
}

export function portraitUri(spec: PortraitSpec): string {
  const [light, mid, deep] = skins[spec.skin];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="16 16 88 88">
<defs>
<radialGradient id="bg" cx="50%" cy="32%" r="75%"><stop offset="0" stop-color="${spec.bg[0]}"/><stop offset="1" stop-color="${spec.bg[1]}"/></radialGradient>
<radialGradient id="sk" cx="42%" cy="36%" r="70%"><stop offset="0" stop-color="${light}"/><stop offset=".6" stop-color="${mid}"/><stop offset="1" stop-color="${deep}"/></radialGradient>
<linearGradient id="tp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${spec.top}"/><stop offset="1" stop-color="${spec.top}" stop-opacity=".75"/></linearGradient>
<radialGradient id="vg" cx="50%" cy="45%" r="70%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></radialGradient>
<filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.5"/></filter>
<filter id="gr"><feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .22 0"/></filter>
</defs>
<rect width="120" height="120" fill="url(#bg)"/>
<g filter="url(#soft)">
<path d="M6 120 C8 94 30 84 60 84 C90 84 112 94 114 120 Z" fill="url(#tp)"/>
<path d="M50 64 H70 V86 C66 90 54 90 50 86 Z" fill="${deep}"/>
<ellipse cx="41.5" cy="56" rx="3.6" ry="5" fill="${mid}"/><ellipse cx="78.5" cy="56" rx="3.6" ry="5" fill="${mid}"/>
<ellipse cx="60" cy="53" rx="19" ry="23" fill="url(#sk)"/>
<path d="M49 50 Q53 48 56 50 M64 50 Q67 48 71 50" stroke="${spec.hairColor}" stroke-width="1.6" fill="none" opacity=".7"/>
<ellipse cx="52.5" cy="55" rx="2" ry="1.4" fill="#2a1e18" opacity=".6"/><ellipse cx="67.5" cy="55" rx="2" ry="1.4" fill="#2a1e18" opacity=".6"/>
<path d="M60 56 Q58 62 60 64" stroke="${deep}" stroke-width="1.4" fill="none" opacity=".7"/>
<path d="M54 68 Q60 71 66 68" stroke="${deep}" stroke-width="1.6" fill="none" opacity=".9"/>
${hairPath(spec.hair, spec.hairColor)}
</g>
<rect width="120" height="120" fill="url(#vg)"/>
<rect width="120" height="120" filter="url(#gr)" opacity=".6"/>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Five illustrated friends for the public entry screen. */
export const landingFaces: PortraitSpec[] = [
  { skin: 0, hair: "long", hairColor: "#8a5a3b", top: "#c9474f", bg: ["#f1e2da", "#b88f80"] },
  { skin: 1, hair: "short", hairColor: "#3b2a20", top: "#2e3a4f", bg: ["#dce3ee", "#8e9bb3"] },
  { skin: 1, hair: "buzz", hairColor: "#4a3426", top: "#2a2a2c", bg: ["#dde2f5", "#8c97c4"] },
  { skin: 2, hair: "bun", hairColor: "#1e1612", top: "#6b5ba8", bg: ["#e6e0f2", "#9b8fbf"] },
  { skin: 3, hair: "short", hairColor: "#1e1612", top: "#2b6f8a", bg: ["#d6ebf0", "#6e9ead"] },
];
