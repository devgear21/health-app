import { sql, type Column, type SQL } from "drizzle-orm";

/**
 * Shared SQL for a reading's review and correction status. `measurementId` is the outer query's measurement id (a column
 * or a raw reference such as sql`m.id`). With a `cutoff`, only reviews and corrections made at or before it count, so a
 * calculation run reads them as they were at its cutoff.
 */
type MeasurementRef = SQL | Column;
type Cutoff = Date | string | undefined;

/** The reading's latest review decision (null when it has not been reviewed). */
export function latestReviewDecision(measurementId: MeasurementRef, cutoff?: Cutoff): SQL<string | null> {
  const beforeCutoff = cutoff === undefined ? sql`` : sql` and er.created_at <= ${cutoff}`;
  return sql<string | null>`(select er.decision from evidence_reviews er where er.measurement_id = ${measurementId}${beforeCutoff} order by er.created_at desc, er.id desc limit 1)`;
}

/** Whether a correction of the reading has been submitted. */
export function superseded(measurementId: MeasurementRef, cutoff?: Cutoff): SQL<boolean> {
  const beforeCutoff = cutoff === undefined ? sql`` : sql` and successor.created_at <= ${cutoff}`;
  return sql<boolean>`exists(select 1 from measurements successor where successor.supersedes_id = ${measurementId}${beforeCutoff})`;
}
