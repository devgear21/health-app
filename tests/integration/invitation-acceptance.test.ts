import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { hashInvitationToken } from "@/domain/auth/invitations";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("invitation lifecycle", () => {
  const migrationUrl = process.env.MIGRATION_DATABASE_URL!;
  const pool = new pg.Pool({ connectionString: migrationUrl });
  const groupId = randomUUID();
  const issuerId = randomUUID();
  const email = `invite-${randomUUID()}@example.invalid`;
  let invitationId: string | undefined;
  let token: string | undefined;
  let acceptedUserId: string | undefined;
  let rateBucketKey: string | undefined;

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic Issuer', $2, true)`,
      [issuerId, `issuer-${randomUUID()}@example.invalid`],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Synthetic Invite Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [groupId, issuerId]);
  });

  afterAll(async () => {
    if (acceptedUserId) {
      await pool.query(`delete from outbox where recipient_email = $1`, [email]);
      await pool.query(`delete from verification where identifier = $1`, [email]);
      await pool.query(`delete from role_grants where user_id = $1`, [acceptedUserId]);
      await pool.query(`delete from participants where user_id = $1`, [acceptedUserId]);
      await pool.query(`delete from memberships where user_id = $1`, [acceptedUserId]);
      await pool.query(`delete from account where user_id = $1`, [acceptedUserId]);
    }
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from invitations where group_id = $1`, [groupId]);
    if (rateBucketKey) await pool.query(`delete from rate_limit_buckets where key = $1`, [rateBucketKey]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    if (acceptedUserId) await pool.query(`delete from "user" where id = $1`, [acceptedUserId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [issuerId]);
    await pool.end();
  });

  it("requires same-origin JSON and persistently rate-limits invalid acceptance attempts", async () => {
    const invalidToken = `invalid-${randomUUID()}-${randomUUID()}`;
    const clientAddress = `synthetic-${randomUUID()}`;
    const { rateLimitKey } = await import("@/server/security/rate-limit");
    const { createHash } = await import("node:crypto");
    rateBucketKey = rateLimitKey(
      "invite-accept",
      clientAddress,
      createHash("sha256").update(invalidToken, "utf8").digest("hex"),
    );
    const { POST } = await import("@/app/api/invitations/accept/route");
    const body = JSON.stringify({
      token: invalidToken,
      email: "nobody@example.invalid",
      password: "synthetic-password-123",
      alias: "Nobody",
      timeZone: "Etc/UTC",
    });
    const crossOrigin = await POST(new Request("http://localhost:3000/api/invitations/accept", {
      method: "POST", body, headers: { "content-type": "application/json", origin: "https://attacker.invalid" },
    }));
    expect(crossOrigin.status).toBe(403);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await POST(new Request("http://localhost:3000/api/invitations/accept", {
        method: "POST", body, headers: {
          "content-type": "application/json", origin: "http://localhost:3000", "x-real-ip": clientAddress,
        },
      }));
      expect(response.status).toBe(400);
    }
    const limited = await POST(new Request("http://localhost:3000/api/invitations/accept", {
      method: "POST", body, headers: {
        "content-type": "application/json", origin: "http://localhost:3000", "x-real-ip": clientAddress,
      },
    }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
  });

  it("requires an active competition administrator and audits issuance and revocation", async () => {
    const { issueInvitation, revokeInvitation } = await import("@/server/services/manage-invitations");
    await expect(issueInvitation(issuerId, {
      groupId,
      recipientEmail: email,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
    await pool.query(
      `insert into role_grants (group_id, user_id, role, granted_by) values ($1, $2, 'competition_admin', $2)`,
      [groupId, issuerId],
    );
    const issued = await issueInvitation(issuerId, {
      groupId,
      recipientEmail: ` ${email.toUpperCase()} `,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      correlationId: randomUUID(),
    });
    invitationId = issued.id;
    token = issued.token;
    const stored = await pool.query(
      `select recipient_email, token_hash, (select count(*) from audit_events where entity_id = $1 and action = 'invitation.issued') as audits
       from invitations where id = $1`,
      [issued.id],
    );
    expect(stored.rows[0]).toEqual({ recipient_email: email, token_hash: hashInvitationToken(issued.token), audits: "1" });
    expect(stored.rows[0].token_hash).not.toContain(issued.token);

    const revoked = await issueInvitation(issuerId, {
      groupId,
      recipientEmail: `revoked-${email}`,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      correlationId: randomUUID(),
    });
    await revokeInvitation(issuerId, {
      groupId,
      invitationId: revoked.id,
      correlationId: randomUUID(),
      reason: "synthetic revocation test",
    });
    const revokedState = await pool.query(
      `select revoked_by, revoked_at is not null as revoked,
       (select count(*) from audit_events where entity_id = $1 and action = 'invitation.revoked') as audits
       from invitations where id = $1`,
      [revoked.id],
    );
    expect(revokedState.rows[0]).toEqual({ revoked_by: issuerId, revoked: true, audits: "1" });
  });

  it("creates the credential identity and all group records exactly once", async () => {
    const { acceptInvitation } = await import("@/server/services/accept-invitation");
    const result = await acceptInvitation({
      token: token!,
      email: email.toUpperCase(),
      password: "synthetic-password-123",
      alias: "Synthetic Invitee",
      timeZone: "Etc/UTC",
      correlationId: randomUUID(),
    });
    acceptedUserId = result.userId;

    const state = await pool.query(
      `select
        (select count(*) from "user" where id = $1 and email = $2 and email_verified = false) as users,
        (select count(*) from account where user_id = $1 and provider_id = 'credential' and password is not null) as accounts,
        (select count(*) from memberships where user_id = $1 and group_id = $3 and status = 'active') as memberships,
        (select count(*) from participants where user_id = $1 and group_id = $3) as participants,
        (select count(*) from role_grants where user_id = $1 and group_id = $3 and role = 'participant' and revoked_at is null) as roles,
        (select count(*) from audit_events where entity_id = $4 and action = 'invitation.accepted') as audits,
        (select count(*) from invitations where id = $4 and accepted_by = $1 and accepted_at is not null) as consumed,
        (select count(*) from outbox where recipient_email = $2 and type = 'verification') as emails`,
      [result.userId, email, groupId, invitationId!],
    );
    expect(state.rows[0]).toEqual({
      users: "1", accounts: "1", memberships: "1", participants: "1",
      roles: "1", audits: "1", consumed: "1", emails: "1",
    });

    const { auth } = await import("@/server/auth/auth");
    await expect(auth.api.signInEmail({
      body: { email, password: "synthetic-password-123" },
    })).rejects.toEqual(expect.objectContaining({ statusCode: 403 }));
  });

  it("rejects reuse without creating another account", async () => {
    const { acceptInvitation } = await import("@/server/services/accept-invitation");
    await expect(acceptInvitation({
      token: token!,
      email,
      password: "different-password-123",
      alias: "Duplicate",
      timeZone: "Etc/UTC",
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "accepted" }));
    const count = await pool.query(`select count(*) from memberships where group_id = $1 and user_id = $2`, [groupId, acceptedUserId]);
    expect(count.rows[0].count).toBe("1");
  });
});
