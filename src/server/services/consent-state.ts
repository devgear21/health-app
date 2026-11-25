import "server-only";

import { eq } from "drizzle-orm";

import { latestConsentDecisions } from "@/domain/profiles/consent";
import { db } from "@/server/db";
import { consentEvents } from "@/server/db/schema";

type Reader = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * A participant's current consent decision per purpose, by the one shared rule: the latest `occurredAt` wins, and on a
 * tie a withdrawal wins. Pass the transaction when the check guards a write in it.
 */
export async function currentConsentDecisions(participantId: string, reader: Reader = db) {
  const events = await reader.select({ purpose: consentEvents.purpose, decision: consentEvents.decision, occurredAt: consentEvents.occurredAt })
    .from(consentEvents).where(eq(consentEvents.participantId, participantId));
  return latestConsentDecisions(events);
}
