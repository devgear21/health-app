import { randomUUID } from "node:crypto";

import { hashPassword } from "better-auth/crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("password reset lifecycle", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const userId = randomUUID();
  const accountId = randomUUID();
  const sessionId = randomUUID();
  const email = `reset-${randomUUID()}@example.invalid`;
  const oldPassword = "synthetic-old-password";
  const newPassword = "synthetic-new-password";

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic Reset', $2, true)`,
      [userId, email],
    );
    await pool.query(
      `insert into account (id, account_id, provider_id, user_id, password, updated_at)
       values ($1, $2, 'credential', $3, $4, now())`,
      [accountId, userId, userId, await hashPassword(oldPassword)],
    );
    await pool.query(
      `insert into session (id, expires_at, token, updated_at, user_id)
       values ($1, now() + interval '1 day', $2, now(), $3)`,
      [sessionId, `reset-session-${randomUUID()}`, userId],
    );
  });

  afterAll(async () => {
    await pool.query(`delete from outbox where recipient_email = $1`, [email]);
    await pool.query(`delete from verification where value = $1`, [userId]);
    await pool.query(`delete from session where user_id = $1`, [userId]);
    await pool.query(`delete from account where user_id = $1`, [userId]);
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  it("queues a non-enumerating reset message, consumes its token, and revokes sessions", async () => {
    const { auth } = await import("@/server/auth/auth");
    const requested = await auth.api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } });
    expect(requested.status).toBe(true);

    const queued = await pool.query(
      `select text_body from outbox where recipient_email = $1 and type = 'password_reset' order by created_at desc limit 1`,
      [email],
    );
    const link = queued.rows[0]?.text_body.match(/https?:\/\/\S+/)?.[0];
    expect(link).toBeTruthy();
    const token = new URL(link).pathname.split("/").at(-1);
    expect(token).toBeTruthy();

    await expect(auth.api.resetPassword({ body: { newPassword, token } })).resolves.toEqual({ status: true });
    await expect(auth.api.resetPassword({ body: { newPassword, token } })).rejects.toEqual(expect.objectContaining({ statusCode: 400 }));

    const sessions = await pool.query(`select count(*) from session where user_id = $1`, [userId]);
    expect(sessions.rows[0].count).toBe("0");
    await expect(auth.api.signInEmail({ body: { email, password: oldPassword } })).rejects.toEqual(expect.objectContaining({ statusCode: 401 }));
    await expect(auth.api.signInEmail({ body: { email, password: newPassword } })).resolves.toEqual(expect.objectContaining({ user: expect.objectContaining({ id: userId }) }));
  });

  it("returns the same public success response for an unknown email", async () => {
    const { auth } = await import("@/server/auth/auth");
    const response = await auth.api.requestPasswordReset({
      body: { email: `unknown-${randomUUID()}@example.invalid`, redirectTo: "/reset-password" },
    });
    expect(response).toEqual({
      status: true,
      message: "If this email exists in our system, check your email for the reset link",
    });
  });
});
