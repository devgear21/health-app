import type { ReactNode } from "react";

export type IconName = "home" | "board" | "plus" | "progress" | "user" | "arrow-up-right" | "arrow-up" | "arrow-down" | "verified" | "award" | "clock" | "history";

const paths: Record<IconName, ReactNode> = {
  home: <><path d="M4 11.2 12 4l8 7.2" /><path d="M6.2 9.6V19a1 1 0 0 0 1 1h9.6a1 1 0 0 0 1-1V9.6" /><path d="M10 20v-5h4v5" /></>,
  board: <><path d="M4 20V11h4.6v9" /><path d="M9.7 20V5h4.6v15" /><path d="M15.4 20v-6H20v6" /><path d="M3 20h18" /></>,
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  progress: <><path d="M3.5 17.5 9 11l3.6 3.4L20.5 6" /><path d="M15.2 6h5.3v5.3" /></>,
  user: <><circle cx="12" cy="8.4" r="3.6" /><path d="M4.8 20c.8-3.6 3.6-5.6 7.2-5.6s6.4 2 7.2 5.6" /></>,
  "arrow-up-right": <><path d="M7 17 17 7" /><path d="M9 7h8v8" /></>,
  "arrow-up": <><path d="M12 19V5" /><path d="m6 11 6-6 6 6" /></>,
  "arrow-down": <><path d="M12 5v14" /><path d="m6 13 6 6 6-6" /></>,
  verified: <><path d="M12 3.2 14.2 5l2.8-.2.8 2.7 2.4 1.5-1 2.6 1 2.6-2.4 1.5-.8 2.7-2.8-.2L12 20.8 9.8 19l-2.8.2-.8-2.7-2.4-1.5 1-2.6-1-2.6 2.4-1.5.8-2.7 2.8.2z" /><path d="m8.8 12.2 2.2 2.2 4.2-4.6" /></>,
  award: <><circle cx="12" cy="9.2" r="5.2" /><path d="m8.6 13.4-1.4 7 4.8-2.6 4.8 2.6-1.4-7" /></>,
  clock: <><circle cx="12" cy="13" r="7.2" /><path d="M12 9v4.2" /><path d="M10 3h4" /></>,
  history: <><path d="M4.2 12a7.8 7.8 0 1 0 2.4-5.6" /><path d="M4 4.6v3.6h3.6" /><path d="M12 8v4.4l2.8 1.8" /></>,
};

/** One stroke weight for every icon in the app. Decorative by default; pass a label when the icon stands alone. */
export function Icon({ name, label, size = 20 }: { name: IconName; label?: string; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>{paths[name]}</svg>;
}

/** The product mark: standings rising inside a rounded tile. */
export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><path d="M4 19.5a8 8 0 0 1 16 0" /><path d="M7.4 19.5a4.6 4.6 0 0 1 9.2 0" /><path d="M12 4v4.2" /><path d="m5.6 6.6 2.2 3" /><path d="m18.4 6.6-2.2 3" /></svg></span>;
}
