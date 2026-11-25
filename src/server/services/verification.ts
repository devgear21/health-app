import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { effectiveProvenance, isVerified } from "@/domain/evidence/verification";
import { db } from "@/server/db";
import { evidenceFiles, measurements } from "@/server/db/schema";

/** Of the given measurements, those that are verified: imported, or with an available report attached. */
export async function verifiedMeasurementIds(ids: string[]): Promise<Set<string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Set();
  const [rows, reports] = await Promise.all([
    db.select({ id: measurements.id, provenance: measurements.provenance }).from(measurements).where(inArray(measurements.id, unique)),
    db.selectDistinct({ measurementId: evidenceFiles.measurementId }).from(evidenceFiles).where(and(inArray(evidenceFiles.measurementId, unique), eq(evidenceFiles.state, "available"))),
  ]);
  const withReport = new Set(reports.map((report) => report.measurementId));
  return new Set(rows.filter((row) => isVerified(effectiveProvenance(row.provenance, withReport.has(row.id)))).map((row) => row.id));
}
