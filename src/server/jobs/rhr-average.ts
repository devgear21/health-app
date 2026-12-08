import "server-only";

import { and, desc, eq, gte, isNotNull, isNull, lt, sql } from "drizzle-orm";

import { addDays, localDate, safeTimeZone } from "@/domain/dates";
import { fixedDevice, syncedMethods } from "@/domain/integrations/marker-source";
import { restingHeartRateAverage, RHR_WINDOW_NIGHTS } from "@/domain/integrations/rhr-rolling";
import { Decimal } from "@/domain/scoring/decimal";
import { db } from "@/server/db";
import { deviceConnections, measurements, participants, wearableDailyValues } from "@/server/db/schema";
import { ingestComputedMeasurement } from "@/server/integrations/ingest";
import { liveMarkerSourceState } from "@/server/integrations/marker-source-state";

/** How often the worker looks for participants due an average. Each participant gets at most one per local day. */
export const RHR_AVERAGE_CHECK_MS = 60 * 60_000;

/**
 * The daily resting heart rate step (spec "Resting heart rate"). For each participant whose resting heart rate Marker
 * Source is a Device Connection, the first check of their local day averages that connection's last 30 nights and
 * submits one "Wearable 30-day average" through the shared intake, unless it equals the last one submitted. One
 * participant's failure is counted and the rest carry on.
 */
export async function runRhrAverageOnce(now = new Date()): Promise<{ submitted: number; failed: number }> {
  const candidates = await db.selectDistinct({ participantId: participants.id, timeZone: participants.timeZone })
    .from(deviceConnections).innerJoin(participants, eq(participants.id, deviceConnections.participantId))
    .where(isNull(deviceConnections.revokedAt));
  let submitted = 0;
  let failed = 0;
  for (const candidate of candidates) {
    try {
      if (await submitAverage(candidate.participantId, localDate(now, safeTimeZone(candidate.timeZone)), now)) submitted += 1;
    } catch {
      failed += 1;
    }
  }
  return { submitted, failed };
}

async function submitAverage(participantId: string, today: string, now: Date): Promise<boolean> {
  const { live, sources } = await liveMarkerSourceState(db, participantId);
  const source = live.find((connection) => connection.id === sources.resting_heart_rate);
  if (!source) return false;

  // Once per local day per source: a Marker Source switch starts the new source's baseline the same day.
  const sourceRecordId = `${source.provider}:rhr30:${participantId}:${today}`;
  const [already] = await db.select({ id: measurements.id }).from(measurements)
    .where(and(eq(measurements.participantId, participantId), eq(measurements.source, source.provider), eq(measurements.sourceEventId, sourceRecordId))).limit(1);
  if (already) return false;

  // Only the current Marker Source's nights count; another connection's nights never mix in.
  const from = addDays(today, -RHR_WINDOW_NIGHTS);
  const nights = await db.select({ localDate: wearableDailyValues.localDate, value: wearableDailyValues.value }).from(wearableDailyValues)
    .where(and(eq(wearableDailyValues.connectionId, source.id), eq(wearableDailyValues.metric, "resting_heart_rate"), gte(wearableDailyValues.localDate, from), lt(wearableDailyValues.localDate, today)));
  const average = restingHeartRateAverage(nights, today);
  if (average === null) return false;

  // "Unchanged" is against the last average this service submitted; a participant's manual Correction of it is theirs.
  const [last] = await db.select({ source: measurements.source, value: sql<string | null>`${measurements.originalPayload}->>'value'` }).from(measurements)
    .where(and(eq(measurements.participantId, participantId), eq(measurements.marker, "resting_heart_rate"), eq(measurements.method, syncedMethods.resting_heart_rate), isNotNull(measurements.createdByService)))
    .orderBy(desc(measurements.capturedAt), desc(measurements.createdAt)).limit(1);
  if (last?.source === source.provider && last.value !== null && new Decimal(last.value).eq(average)) return false;

  const result = await ingestComputedMeasurement(source.id, {
    sourceRecordId,
    measurement: { marker: "resting_heart_rate", value: average, unit: "bpm" },
    capturedAt: now.toISOString(),
    method: syncedMethods.resting_heart_rate,
    deviceModel: fixedDevice(source.provider, "resting_heart_rate")!,
    sourcePayload: { nights: nights.length, firstNight: from, lastNight: addDays(today, -1) },
  });
  return "outcome" in result && (result.outcome === "stored" || result.outcome === "corrected");
}
