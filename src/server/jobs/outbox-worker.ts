import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";

import { outbox } from "@/server/db/schema";

const MAX_ATTEMPTS = 5;
const LEASE_MS = 60_000;

type ClaimedMessage = {
  id: string;
  type: string;
  recipient_email: string;
  subject: string;
  text_body: string;
  attempts: number;
};

export function retryDelayMs(attempt: number): number {
  return Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.max(0, attempt - 1));
}

export function classifyDeliveryError(error: unknown): "smtp_auth" | "smtp_connection" | "smtp_delivery" {
  const code = (error as { code?: unknown })?.code;
  if (code === "EAUTH") return "smtp_auth";
  if (code === "ECONNREFUSED" || code === "ECONNECTION" || code === "ETIMEDOUT" || code === "EDNS") {
    return "smtp_connection";
  }
  return "smtp_delivery";
}

export async function runOutboxOnce(options: {
  deliver: (message: { recipientEmail: string; subject: string; textBody: string }) => Promise<void>;
  now?: Date;
  leaseOwner?: string;
}): Promise<"idle" | "sent" | "retry_scheduled" | "failed"> {
  const now = options.now ?? new Date();
  const { db } = await import("@/server/db");
  const leaseOwner = options.leaseOwner ?? randomUUID();
  const leasedUntil = new Date(now.getTime() + LEASE_MS);
  const result = await db.execute<ClaimedMessage>(sql`
    with candidate as (
      select id from outbox
      where state = 'pending'
        and available_at <= ${now}
        and (leased_until is null or leased_until <= ${now})
      order by created_at, id
      limit 1
      for update skip locked
    )
    update outbox
    set lease_owner = ${leaseOwner}::uuid,
        leased_until = ${leasedUntil},
        attempts = outbox.attempts + 1
    from candidate
    where outbox.id = candidate.id
    returning outbox.id, outbox.type, outbox.recipient_email, outbox.subject,
      outbox.text_body, outbox.attempts
  `);
  const message = result.rows[0];
  if (!message) return "idle";

  try {
    await options.deliver({
      recipientEmail: message.recipient_email,
      subject: message.subject,
      textBody: message.text_body,
    });
    await db.update(outbox).set({
      state: "sent",
      sentAt: now,
      leasedUntil: null,
      leaseOwner: null,
      lastErrorCode: null,
    }).where(and(eq(outbox.id, message.id), eq(outbox.leaseOwner, leaseOwner)));
    return "sent";
  } catch (error) {
    const terminal = message.attempts >= MAX_ATTEMPTS;
    await db.update(outbox).set({
      state: terminal ? "failed" : "pending",
      availableAt: terminal ? now : new Date(now.getTime() + retryDelayMs(message.attempts)),
      leasedUntil: null,
      leaseOwner: null,
      lastErrorCode: classifyDeliveryError(error),
    }).where(and(eq(outbox.id, message.id), eq(outbox.leaseOwner, leaseOwner)));
    return terminal ? "failed" : "retry_scheduled";
  }
}
