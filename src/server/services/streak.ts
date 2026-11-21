import "server-only";

import { eq, sql } from "drizzle-orm";

import { streakSubmissions } from "@/domain/engagement/badges";
import { db } from "@/server/db";
import { measurements } from "@/server/db/schema";

/** A participant's submission times that count towards the weekly streak, by the same rule the calculation uses. */
export async function streakSubmissionTimes(participantId: string): Promise<string[]> {
  const rows = await db.select({
    createdAt: measurements.createdAt,
    reviewDecision: sql<string | null>`(select er.decision from evidence_reviews er where er.measurement_id = ${measurements.id} order by er.created_at desc, er.id desc limit 1)`,
    superseded: sql<boolean>`exists(select 1 from measurements successor where successor.supersedes_id = ${measurements.id})`,
  }).from(measurements).where(eq(measurements.participantId, participantId));
  return streakSubmissions(rows.map((row) => ({ submittedAt: row.createdAt.toISOString(), reviewDecision: row.reviewDecision, superseded: Boolean(row.superseded) })));
}
