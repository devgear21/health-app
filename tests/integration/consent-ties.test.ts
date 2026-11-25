import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { structuredImportColumns } from "@/contracts/imports";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

// Issue 19: every consent gate uses the same tie rule as latestConsentDecisions, so a withdrawal wins a tie on
// occurredAt even when the grant was recorded after it.
run.sequential("consent gates on a timestamp tie", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const ownerId = randomUUID();
  const adminId = randomUUID();
  const participantId = randomUUID();
  const storageKeys: string[] = [];
  const header = structuredImportColumns.join(",");
  const pdfBytes = new TextEncoder().encode("%PDF-1.4\nSynthetic evidence only\n%%EOF");

  /** Record a decision at `occurredAt`, with `recordedAt` as the row's insertion time. */
  const consent = (purpose: string, decision: string, occurredAt: string, recordedAt: string) => pool.query(
    `insert into consent_events (participant_id, actor_id, purpose, notice_version, decision, occurred_at, created_at)
     values ($1, $2, $3, 'draft-test', $4, $5, $6)`,
    [participantId, ownerId, purpose, decision, occurredAt, recordedAt],
  );
  /** A grant and a withdrawal at the same instant, with the grant recorded after the withdrawal. */
  const tie = async (purpose: string, at: string) => {
    await consent(purpose, "withdrawn", at, "2026-06-01T00:00:00Z");
    await consent(purpose, "granted", at, "2026-06-01T00:00:01Z");
  };

  const submit = async () => (await import("@/server/services/submit-measurement")).submitOwnMeasurement(ownerId, {
    measurement: { marker: "vo2_max", value: "40", unit: "ml/kg/min" },
    capturedAt: "2026-01-10T08:00:00Z", sourceTimeZone: "Etc/UTC", method: "wearable estimate",
    sourceEventId: randomUUID(), correlationId: randomUUID(),
  });
  const importRow = async () => {
    const { importStructuredMeasurements } = await import("@/server/services/import-measurements");
    const content = [header, `health-measurements-v2,${participantId},${randomUUID()},2026-01-10T08:00:00Z,Etc/UTC,vo2_max,42.5,ml/kg/min,supervised test,Device A`].join("\n");
    const result = await importStructuredMeasurements(adminId, { groupId, content, correlationId: randomUUID() });
    const rows = await pool.query(`select error_code from import_rows where batch_id = $1`, [result.id]);
    return rows.rows.map((row) => row.error_code as string | null);
  };
  const upload = async () => {
    const created = await (await import("@/server/services/evidence-files")).storeOwnEvidenceFile(ownerId, {
      file: new File([pdfBytes], "report.pdf", { type: "application/pdf" }), correlationId: randomUUID(),
    });
    const [row] = (await pool.query(`select storage_key from evidence_files where id = $1`, [created.id])).rows;
    storageKeys.push(row.storage_key);
    return created;
  };

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values ($1, 'Tie Owner', $2, true), ($3, 'Tie Admin', $4, true)`,
      [ownerId, `tie-owner-${randomUUID()}@example.invalid`, adminId, `tie-admin-${randomUUID()}@example.invalid`],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Consent Tie Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2), ($1, $3)`, [groupId, ownerId, adminId]);
    await pool.query(
      `insert into role_grants (group_id, user_id, role, granted_by) values ($1, $2, 'participant', $3), ($1, $3, 'competition_admin', $3)`,
      [groupId, ownerId, adminId],
    );
    await pool.query(
      `insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Tie Owner', 'Etc/UTC')`,
      [participantId, groupId, ownerId],
    );
    await consent("health_data_processing", "granted", "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z");
    await consent("evidence_files", "granted", "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z");
  });

  afterAll(async () => {
    const { removePrivateFile } = await import("@/server/storage/private-files");
    for (const key of storageKeys) await removePrivateFile(key);
    await pool.query(`delete from import_rows where batch_id in (select id from import_batches where group_id = $1)`, [groupId]);
    await pool.query(`delete from import_batches where group_id = $1`, [groupId]);
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from evidence_files where group_id = $1`, [groupId]);
    await pool.query(`delete from evidence_reviews where measurement_id in (select id from measurements where group_id = $1)`, [groupId]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from consent_events where participant_id = $1`, [participantId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1, $2)`, [ownerId, adminId]);
    await pool.end();
  });

  it("refuses submission, import and upload when a health-data withdrawal ties a later-recorded grant", async () => {
    await tie("health_data_processing", "2026-02-01T00:00:00Z");
    await expect(submit()).rejects.toEqual(expect.objectContaining({ code: "consent_required" }));
    expect(await importRow()).toEqual(["consent_required"]);
    await expect(upload()).rejects.toEqual(expect.objectContaining({ code: "consent_required" }));
  });

  it("allows all three again after a later re-grant", async () => {
    await consent("health_data_processing", "granted", "2026-03-01T00:00:00Z", "2026-06-01T00:00:02Z");
    await expect(submit()).resolves.toBeDefined();
    expect(await importRow()).toEqual([null]);
    await expect(upload()).resolves.toBeDefined();
  });

  it("refuses upload when an evidence-file withdrawal ties a later-recorded grant", async () => {
    await tie("evidence_files", "2026-04-01T00:00:00Z");
    await expect(upload()).rejects.toEqual(expect.objectContaining({ code: "consent_required" }));
  });
});
