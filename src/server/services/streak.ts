import "server-only";

import { eq } from "drizzle-orm";

import { streakSubmissions } from "@/domain/engagement/badges";
import { db } from "@/server/db";
import { latestReviewDecision } from "@/server/db/measurement-status";
import { measurements } from "@/server/db/schema";

/** A participant's submission times that count towards the weekly streak, by the same rule the calculation uses. */
export async function streakSubmissionTimes(participantId: string): Promise<string[]> {
  const rows = await db.select({
    createdAt: measurements.createdAt,
    reviewDecision: latestReviewDecision(measurements.id),
  }).from(measurements).where(eq(measurements.participantId, participantId));
  return streakSubmissions(rows.map((row) => ({ submittedAt: row.createdAt.toISOString(), reviewDecision: row.reviewDecision })));
}
