import "server-only";

import { and, eq } from "drizzle-orm";

import { projectCategoryAwards, type CategoryAward, type ProgressMode } from "@/domain/engagement/category-awards";
import { db } from "@/server/db";
import { competesIn } from "@/server/db/competing";
import { calculationRuns, participants, scoreSnapshots } from "@/server/db/schema";

/** The category awards for one published calculation run, using the season's progress formula. Only participants still competing in the season can hold one. */
export async function categoryAwardsForRun(runId: string, rules: unknown): Promise<CategoryAward[]> {
  const mode = rules && typeof rules === "object" ? (rules as { progressMode?: unknown }).progressMode : undefined;
  const progressMode: ProgressMode = mode === "capped" || mode === "original" ? mode : "protected";
  const rows = await db.select({ participantId: scoreSnapshots.participantId, alias: participants.alias, healthRank: scoreSnapshots.healthRank, improvementRank: scoreSnapshots.improvementRank, improvementScore: scoreSnapshots.improvementScore, trace: scoreSnapshots.trace })
    .from(scoreSnapshots).innerJoin(participants, eq(participants.id, scoreSnapshots.participantId)).innerJoin(calculationRuns, eq(calculationRuns.id, scoreSnapshots.runId))
    .where(and(eq(scoreSnapshots.runId, runId), competesIn(calculationRuns.seasonId, scoreSnapshots.participantId)));
  return projectCategoryAwards(rows, progressMode);
}
