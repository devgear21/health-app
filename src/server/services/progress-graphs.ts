import "server-only";

import { and, eq } from "drizzle-orm";

import type { GraphReading } from "@/domain/dashboard/progress";
import { db } from "@/server/db";
import { inStandingsHistory } from "./standings";
import { measurements, publications, scoreSnapshots, seasons } from "@/server/db/schema";

/** A participant's readings and their overall score from every update in the standings history (superseded ones included, withdrawn ones not), for the progress graphs. */
export async function participantGraphData(groupId: string, participantId: string): Promise<{ readings: GraphReading[]; updates: Array<{ publishedAt: Date; overallScore: string | null }> }> {
  const [readings, updates] = await Promise.all([
    db.select({ id: measurements.id, marker: measurements.marker, capturedAt: measurements.capturedAt, normalizedPayload: measurements.normalizedPayload, supersedesId: measurements.supersedesId })
      .from(measurements).where(and(eq(measurements.groupId, groupId), eq(measurements.participantId, participantId))),
    db.select({ publishedAt: publications.publishedAt, overallScore: scoreSnapshots.overallScore })
      .from(publications).innerJoin(seasons, eq(seasons.id, publications.seasonId))
      .innerJoin(scoreSnapshots, and(eq(scoreSnapshots.runId, publications.runId), eq(scoreSnapshots.participantId, participantId)))
      .where(and(eq(seasons.groupId, groupId), inStandingsHistory())),
  ]);
  return { readings, updates: updates.flatMap((update) => (update.publishedAt ? [{ publishedAt: update.publishedAt, overallScore: update.overallScore }] : [])) };
}
