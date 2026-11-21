import "server-only";

import { and, desc, eq, sql, type SQL } from "drizzle-orm";

import { calculationAsOf } from "@/domain/calculation/as-of";
import { comparisonPublication, standingsHistory } from "@/domain/leaderboard/projection";
import { standingsAreFinal } from "@/domain/scheduling/standings";
import { db } from "@/server/db";
import { calculationRuns, publications, scoringConfigs, seasons } from "@/server/db/schema";

/**
 * Standings history for the publications matching `where`: published ones and those a later day's update replaced,
 * never withdrawn ones or ones an admin replaced on the same as-of day.
 */
async function standingsHistoryWhere(where: SQL | undefined) {
  const rows = await db.select({
    id: publications.id, runId: publications.runId, publishedAt: publications.publishedAt, state: publications.state, supersedesId: publications.supersedesId,
    manifestAsOf: sql<string | null>`${calculationRuns.inputManifest}->>'asOf'`, cutoffAt: calculationRuns.cutoffAt, endsOn: seasons.endsOn,
  }).from(publications).innerJoin(calculationRuns, eq(calculationRuns.id, publications.runId)).innerJoin(seasons, eq(seasons.id, publications.seasonId)).where(where);
  return standingsHistory(rows.map(({ manifestAsOf, cutoffAt, endsOn, ...row }) => ({
    ...row, asOf: manifestAsOf ?? calculationAsOf({ cutoffAt, seasonEndsOn: String(endsOn) }),
  })));
}

/** The ids of every publication in the group's standings history, across its seasons. */
export async function groupStandingsHistoryIds(groupId: string): Promise<Set<string>> {
  return new Set((await standingsHistoryWhere(eq(seasons.groupId, groupId))).map((publication) => publication.id));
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
  const history = await standingsHistoryWhere(eq(publications.seasonId, published.seasonId));
  return {
    ...published,
    history,
    previous: comparisonPublication(history, published),
    final: standingsAreFinal({ seasonEnded: published.endedAt !== null, seasonEndsOn: published.endsOn, asOf: published.asOf }),
  };
}
