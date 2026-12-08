/** Which of a competition's seasons is "the current season" for rosters, the dashboard and the Season Participants view. */

export const seasonStates = ["draft", "approved", "active", "ended", "archived"] as const;
export type SeasonState = (typeof seasonStates)[number];

type CandidateSeason = { id: string; state: SeasonState; startsOn: string };

/**
 * The running season (the newest active one); else the next approved season to start; else the season of the latest
 * publication. Draft seasons are never current. Undefined when there is none.
 */
export function currentSeason<Season extends CandidateSeason>(seasons: Season[], latest: { publishedSeasonId: string | null }): Season | undefined {
  const byStart = [...seasons].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return byStart.filter((season) => season.state === "active").at(-1)
    ?? byStart.find((season) => season.state === "approved")
    ?? seasons.find((season) => season.id === latest.publishedSeasonId && season.state !== "draft");
}
