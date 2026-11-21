import type { ScheduledRunKind } from "./whats-due";

/**
 * The email participants get for a new publication. Scheduled daily updates send none, so nobody is emailed every day;
 * the final standings send the results email; an admin's manual publication keeps the existing emails.
 */
export function publicationEmail(input: { schedule: ScheduledRunKind | null; replacesEarlier: boolean }): "published" | "replaced" | null {
  if (input.schedule === "daily") return null;
  if (input.schedule === "final") return "published";
  return input.replacesEarlier ? "replaced" : "published";
}

/**
 * Whether a publication is the season's final standings: the season has been ended and the publication covers its last day.
 * Until then category awards name their current holders.
 */
export function standingsAreFinal(input: { seasonEnded: boolean; seasonEndsOn: string; asOf: string | null }): boolean {
  return input.seasonEnded && input.asOf !== null && input.asOf.slice(0, 10) >= input.seasonEndsOn.slice(0, 10);
}
