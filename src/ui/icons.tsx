import type { ReactNode } from "react";

export type IconName = "home" | "board" | "plus" | "progress" | "user" | "people" | "arrow-right" | "arrow-up-right" | "arrow-up" | "arrow-down" | "chevron-right" | "chevron-left" | "verified" | "award" | "clock" | "history" | "lock" | "pencil" | "scale" | "eye" | "mail" | "sun" | "moon";

const paths: Record<IconName, ReactNode> = {
  home: <><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></>,
  board: <><path d="M8 21h8" /><path d="M12 17v4" /><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4.5a.5.5 0 0 0-.5.5V7a3 3 0 0 0 3 3" /><path d="M17 6h2.5a.5.5 0 0 1 .5.5V7a3 3 0 0 1-3 3" /></>,
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  progress: <><path d="M4 4v15a1 1 0 0 0 1 1h15" /><path d="m7.5 15 4-4.5 3 2.5 5-6" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.9-3.7 3.8-5.8 7.5-5.8s6.6 2.1 7.5 5.8" /></>,
  people: <><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.7-3.4 3.2-5.4 6.5-5.4s5.8 2 6.5 5.4" /><path d="M15 5.2a3.5 3.5 0 0 1 0 6.6" /><path d="M17.5 14.9c2.2.6 3.6 2.4 4 5.1" /></>,
  "arrow-right": <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  "arrow-up-right": <><path d="M7 17 17 7" /><path d="M9 7h8v8" /></>,
  "arrow-up": <><path d="M12 19V5" /><path d="m6 11 6-6 6 6" /></>,
  "arrow-down": <><path d="M12 5v14" /><path d="m6 13 6 6 6-6" /></>,
  "chevron-right": <path d="m9 6 6 6-6 6" />,
  "chevron-left": <path d="m15 6-6 6 6 6" />,
  verified: <><path d="M12 3.2 14.2 5l2.8-.2.8 2.7 2.4 1.5-1 2.6 1 2.6-2.4 1.5-.8 2.7-2.8-.2L12 20.8 9.8 19l-2.8.2-.8-2.7-2.4-1.5 1-2.6-1-2.6 2.4-1.5.8-2.7 2.8.2z" /><path d="m8.8 12.2 2.2 2.2 4.2-4.6" /></>,
  award: <><circle cx="12" cy="9" r="5.5" /><path d="m8.6 13.4-1.4 7.1 4.8-2.6 4.8 2.6-1.4-7.1" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  history: <><path d="M4.2 12a7.8 7.8 0 1 0 2.4-5.6" /><path d="M4 4.6v3.6h3.6" /><path d="M12 8v4.4l2.8 1.8" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  pencil: <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  scale: <><path d="M12 4v16" /><path d="M7 20h10" /><path d="M5 7h14" /><path d="m5 7-3 6a3 3 0 0 0 6 0z" /><path d="m19 7-3 6a3 3 0 0 0 6 0z" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  mail: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="m3.5 7 8.5 6 8.5-6" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2" /><path d="M12 19.5v2" /><path d="m5.3 5.3 1.4 1.4" /><path d="m17.3 17.3 1.4 1.4" /><path d="M2.5 12h2" /><path d="M19.5 12h2" /><path d="m5.3 18.7 1.4-1.4" /><path d="m17.3 6.7 1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
};

/** One stroke weight for every icon in the app. Decorative by default; pass a label when the icon stands alone. */
export function Icon({ name, label, size = 20 }: { name: IconName; label?: string; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>{paths[name]}</svg>;
}

/** The product mark: standings rising. Arcs in the ink colour, the rays in the copper accent. */
export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round">
    <g stroke="currentColor"><path d="M3.5 19.5a8.5 8.5 0 0 1 17 0" /><path d="M7.4 19.5a4.6 4.6 0 0 1 9.2 0" /></g>
    <g style={{ stroke: "var(--accent, #e39a5b)" }} strokeWidth="2.4"><path d="M12 3.5v4.2" /><path d="m5.4 6.2 2.3 3" /><path d="m18.6 6.2-2.3 3" /></g>
  </svg></span>;
}

/** The small round arrow disc that closes every tappable tile. */
export function ArrowDisc({ dark = true }: { dark?: boolean }) {
  return <span className={`arrow-disc${dark ? "" : " is-light"}`} aria-hidden="true"><Icon name="arrow-right" size={16} /></span>;
}
