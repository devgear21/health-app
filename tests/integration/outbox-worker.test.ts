import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("SMTP outbox worker", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const createdIds: string[] = [];

  afterAll(async () => {
    if (createdIds.length > 0) await pool.query(`delete from outbox where id = any($1::uuid[])`, [createdIds]);
    await pool.end();
  });

  // The worker leases oldest-first; backdating created_at keeps these rows ahead of any pending backlog in a shared local database.
  it("leases and delivers a message to local Mailpit exactly once", async () => {
    const id = randomUUID();
    const recipient = `mailpit-${randomUUID()}@example.invalid`;
    createdIds.push(id);
    await pool.query(
      `insert into outbox (id, type, recipient_email, subject, text_body, deduplication_key, available_at, created_at)
       values ($1, 'verification', $2, 'Synthetic SMTP verification', 'Synthetic body with no health values', $3, '2000-01-01', '2000-01-01')`,
      [id, recipient, `smtp-test:${randomUUID()}`],
    );

    const { runOutboxOnce } = await import("@/server/jobs/outbox-worker");
    const { deliverSmtpMessage } = await import("@/server/notifications/smtp");
    await expect(runOutboxOnce({ deliver: deliverSmtpMessage })).resolves.toBe("sent");

    const state = await pool.query(
      `select state, attempts, sent_at is not null as sent, lease_owner, leased_until, last_error_code
       from outbox where id = $1`,
      [id],
    );
    expect(state.rows[0]).toEqual({
      state: "sent", attempts: 1, sent: true, lease_owner: null, leased_until: null, last_error_code: null,
    });

    const response = await fetch("http://127.0.0.1:8025/api/v1/messages");
    expect(response.ok).toBe(true);
    const mailbox = JSON.stringify(await response.json());
    expect(mailbox).toContain(recipient);
    expect(mailbox).toContain("Synthetic SMTP verification");
  });

  it("releases a failed lease and schedules a sanitized retry", async () => {
    const id = randomUUID();
    const now = new Date("2026-10-23T12:00:00.000Z");
    createdIds.push(id);
    await pool.query(
      `insert into outbox (id, type, recipient_email, subject, text_body, deduplication_key, available_at, created_at)
       values ($1, 'password_reset', 'retry@example.invalid', 'Synthetic retry', 'No health values', $2, '2000-01-01', '2000-01-01')`,
      [id, `retry-test:${randomUUID()}`],
    );
    const { runOutboxOnce } = await import("@/server/jobs/outbox-worker");
    await expect(runOutboxOnce({
      now,
      deliver: async () => { throw Object.assign(new Error("smtp password secret"), { code: "ECONNREFUSED" }); },
    })).resolves.toBe("retry_scheduled");

    const state = await pool.query(
      `select state, attempts, available_at, lease_owner, leased_until, last_error_code from outbox where id = $1`,
      [id],
    );
    expect(state.rows[0]).toEqual({
      state: "pending",
      attempts: 1,
      available_at: new Date("2026-10-23T12:00:30.000Z"),
      lease_owner: null,
      leased_until: null,
      last_error_code: "smtp_connection",
    });
  });
});
