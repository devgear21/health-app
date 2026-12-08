/**
 * The app bar's people icon: its accessible label, and the badge counting incoming open friend requests (none at zero,
 * capped at "9+" so it stays a small pill while the label still says the full number).
 */
export function friendRequestsBadge(incoming: number): { label: string; badge: string | null } {
  if (incoming <= 0) return { label: "Friends", badge: null };
  return {
    label: `Friends, ${incoming} friend ${incoming === 1 ? "request" : "requests"}`,
    badge: incoming > 9 ? "9+" : String(incoming),
  };
}
