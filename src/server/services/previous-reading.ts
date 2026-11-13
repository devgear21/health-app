import "server-only";

import { and, desc, eq, lt, ne, notExists, sql } from "drizzle-orm";

import { changeFlags } from "@/domain/evidence/review-policy";
import type { db } from "@/server/db";
import { measurements } from "@/server/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Flags a jump from the participant's latest earlier reading of the same marker, ignoring readings that have been corrected.
export async function largeChangeFlags(tx: Tx, input: { participantId: string; marker: string; capturedAt: Date; normalizedPayload: Record<string, unknown>; supersedesId?: string }): Promise<string[]> {
  const successor = tx.select({ id: sql`1` }).from(sql`measurements successor`).where(sql`successor.supersedes_id = ${measurements.id}`);
  const [previous] = await tx.select({ normalizedPayload: measurements.normalizedPayload }).from(measurements).where(and(
    eq(measurements.participantId, input.participantId),
    eq(measurements.marker, input.marker),
    lt(measurements.capturedAt, input.capturedAt),
    input.supersedesId ? ne(measurements.id, input.supersedesId) : undefined,
    notExists(successor),
  )).orderBy(desc(measurements.capturedAt), desc(measurements.createdAt)).limit(1);
  const payload = previous?.normalizedPayload;
  return changeFlags(input.marker, payload && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : null, input.normalizedPayload);
}
