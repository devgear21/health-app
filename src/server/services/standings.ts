import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { comparisonPublication, standingsHistoryStates } from "@/domain/leaderboard/projection";
import { standingsAreFinal } from "@/domain/scheduling/standings";
import { db } from "@/server/db";
import { calculationRuns, publications, scoringConfigs, seasons } from "@/server/db/schema";

/** Publications in a season's standings history: the current one and those it superseded, never withdrawn ones. */
export const inStandingsHistory = () => inArray(publications.state, [...standingsHistoryStates]);

/** A season's standings history, for movement this week and the season strip. */
export function standingsHistory(seasonId: string) {
  return db.select({ id: publications.id, runId: publications.runId, publishedAt: publications.publishedAt, state: publications.state })
    .from(publications).where(and(eq(publications.seasonId, seasonId), inStandingsHistory()));
}

/**
 * The group's current published standings: the season and publication on show, its history, the publication movement
 * is measured against and whether these are the season's final standings. Null before anything is published.
 */
export async function currentStandings(groupId: string) {
  const [published] = await db.select({
    seasonId: seasons.id, seasonName: seasons.name, startsOn: seasons.startsOn, endsOn: seasons.endsOn, endedAt: seasons.endedAt,
    publicationId: publications.id, runId: publications.runId, sequence: publications.sequence, publishedAt: publications.publishedAt,
    rules: scoringConfigs.rules, asOf: sql<string | null>`${calculationRuns.inputManifest}->>'asOf'`,
  }).from(seasons).innerJoin(publications, eq(publications.id, seasons.currentPublicationId)).innerJoin(calculationRuns, eq(calculationRuns.id, publications.runId))
    .innerJoin(scoringConfigs, eq(scoringConfigs.id, seasons.configId)).where(and(eq(seasons.groupId, groupId), eq(publications.state, "published")))
    .orderBy(desc(publications.publishedAt)).limit(1);
  if (!published) return null;
  const history = await standingsHistory(published.seasonId);
  return {
    ...published,
    history,
    previous: comparisonPublication(history, published),
    final: standingsAreFinal({ seasonEnded: published.endedAt !== null, seasonEndsOn: published.endsOn, asOf: published.asOf }),
  };
}
