import { and, eq } from "drizzle-orm";

import type { Tx } from "@/server/db";
import { auditEvents } from "@/server/db/schema";

type AuditEvent = Omit<typeof auditEvents.$inferInsert, "revision" | "id" | "createdAt"> & { entityType: string; entityId: string };

/** Records an audit event as the next revision of its entity, inside the caller's transaction. */
export async function recordAuditEvent(tx: Tx, event: AuditEvent): Promise<void> {
  const previous = await tx.select({ revision: auditEvents.revision }).from(auditEvents)
    .where(and(eq(auditEvents.entityType, event.entityType), eq(auditEvents.entityId, event.entityId)));
  const revision = previous.reduce((highest, row) => Math.max(highest, row.revision), 0) + 1;
  await tx.insert(auditEvents).values({ ...event, revision });
}
