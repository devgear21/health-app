import "server-only";

import { db } from "@/server/db";
import { outbox } from "@/server/db/schema";
import { buildAuthEmail, type AuthEmailKind } from "./auth-email";

export async function enqueueAuthEmail(kind: AuthEmailKind, recipientEmail: string, url: string): Promise<void> {
  const message = buildAuthEmail(kind, recipientEmail, url);
  await db.insert(outbox).values({
    type: message.kind,
    recipientEmail: message.recipientEmail,
    subject: message.subject,
    textBody: message.textBody,
    deduplicationKey: message.deduplicationKey,
  }).onConflictDoNothing({ target: outbox.deduplicationKey });
}
