import "server-only";

import { and, eq, sql } from "drizzle-orm";

import type { GraphReading } from "@/domain/dashboard/progress";
import { healthDataWithdrawnAt } from "@/domain/profiles/consent";
import { db } from "@/server/db";
import { consentEvents, measurements, publications, scoreSnapshots, seasons } from "@/server/db/schema";
import { inStandingsHistory } from "./standings";

/**
 * A participant's readings (with their latest review decision, so graphs leave out readings that do not count), their
 * overall score from every update in the standings history (superseded ones included, withdrawn ones not), and whether
 * they have withdrawn health-data consent.
 */
export async function participantGraphData(groupId: string, participantId: string, now = new Date()): Promise<{ readings: GraphReading[]; updates: Array<{ publishedAt: Date; overallScore: string | null }>; healthDataWithdrawn: boolean }> {
  const [readings, updates, consents] = await Promise.all([
    db.select({
      id: measurements.id, marker: measurements.marker, capturedAt: measurements.capturedAt, normalizedPayload: measurements.normalizedPayload, supersedesId: measurements.supersedesId,
      intakeFlags: measurements.intakeFlags,
      reviewDecision: sql<string | null>`(select er.decision from evidence_reviews er where er.measurement_id = ${measurements.id} order by er.created_at desc, er.id desc limit 1)`,
    }).from(measurements).where(and(eq(measurements.groupId, groupId), eq(measurements.participantId, participantId))),
    db.select({ publishedAt: publications.publishedAt, overallScore: scoreSnapshots.overallScore })
      .from(publications).innerJoin(seasons, eq(seasons.id, publications.seasonId))
      .innerJoin(scoreSnapshots, and(eq(scoreSnapshots.runId, publications.runId), eq(scoreSnapshots.participantId, participantId)))
      .where(and(eq(seasons.groupId, groupId), inStandingsHistory())),
    db.select({ purpose: consentEvents.purpose, decision: consentEvents.decision, occurredAt: consentEvents.occurredAt }).from(consentEvents).where(eq(consentEvents.participantId, participantId)),
  ]);
  return {
    readings: readings.map((reading) => ({ ...reading, intakeFlags: Array.isArray(reading.intakeFlags) ? reading.intakeFlags.map(String) : [] })),
    updates: updates.flatMap((update) => (update.publishedAt ? [{ publishedAt: update.publishedAt, overallScore: update.overallScore }] : [])),
    healthDataWithdrawn: healthDataWithdrawnAt(consents, now),
  };
}
