import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { structuredImportColumns } from "@/contracts/imports";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("structured measurement imports", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const adminId = randomUUID();
  const ordinaryId = randomUUID();
  const participantId = randomUUID();
  const noConsentParticipantId = randomUUID();
  const correlationId = randomUUID();
  const header = structuredImportColumns.join(",");

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values
       ($1, 'Import Admin', $2, true), ($3, 'Ordinary Member', $4, true)`,
      [adminId, `import-admin-${randomUUID()}@example.invalid`, ordinaryId, `import-member-${randomUUID()}@example.invalid`],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Import Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2), ($1, $3)`, [groupId, adminId, ordinaryId]);
    await pool.query(
      `insert into role_grants (group_id, user_id, role, granted_by) values
       ($1, $2, 'competition_admin', $2), ($1, $3, 'participant', $2)`,
      [groupId, adminId, ordinaryId],
    );
    await pool.query(
      `insert into participants (id, group_id, alias, time_zone) values
       ($1, $3, 'Import One', 'Etc/UTC'), ($2, $3, 'Import No Consent', 'Etc/UTC')`,
      [participantId, noConsentParticipantId, groupId],
    );
    await pool.query(
      `insert into consent_events (participant_id, actor_id, purpose, notice_version, decision)
       values ($1, $2, 'health_data_processing', 'draft-test', 'granted')`,
      [participantId, adminId],
    );
  });

  afterAll(async () => {
    await pool.query(`delete from import_rows where batch_id in (select id from import_batches where group_id = $1)`, [groupId]);
    await pool.query(`delete from import_batches where group_id = $1`, [groupId]);
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from evidence_reviews where measurement_id in (select id from measurements where group_id = $1)`, [groupId]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from consent_events where participant_id in ($1, $2)`, [participantId, noConsentParticipantId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1, $2)`, [adminId, ordinaryId]);
    await pool.end();
  });

  it("isolates invalid and consent-blocked rows while importing valid verified provenance", async () => {
    const { importStructuredMeasurements } = await import("@/server/services/import-measurements");
    const content = [
      header,
      `health-measurements-v1,${participantId},provider-1,2026-01-10T08:00:00Z,Etc/UTC,vo2_max,42.5,ml/kg/min,,,supervised test,Device A`,
      `health-measurements-v1,${noConsentParticipantId},provider-2,2026-01-10T08:00:00Z,Etc/UTC,body_fat,20.1,%25,,,scan,Device B`.replace("%25", "%"),
      "too,few,columns",
    ].join("\n");

    const result = await importStructuredMeasurements(adminId, { groupId, content, correlationId });
    expect(result).toMatchObject({ replay: false, state: "completed_with_errors", totalRows: 3, importedRows: 1, replayedRows: 0, failedRows: 2 });

    const measurement = await pool.query(
      `select source, source_event_id, provenance, original_unit, normalization_version, created_by
       from measurements where group_id = $1`,
      [groupId],
    );
    expect(measurement.rows).toEqual([{
      source: "structured_csv", source_event_id: "provider-1", provenance: "verified_import",
      original_unit: "ml/kg/min", normalization_version: "structured-csv-v1", created_by: adminId,
    }]);
    const failures = await pool.query(
      `select line, error_code from import_rows where batch_id = $1 and state = 'failed' order by line`,
      [result.id],
    );
    expect(failures.rows).toEqual([{ line: 3, error_code: "consent_required" }, { line: 4, error_code: "column_count" }]);

    const replay = await importStructuredMeasurements(adminId, { groupId, content, correlationId: randomUUID() });
    expect(replay).toMatchObject({ id: result.id, replay: true });
  });

  it("replays a provider event across files and rejects changed semantic reuse", async () => {
    const { importStructuredMeasurements } = await import("@/server/services/import-measurements");
    const replayContent = [
      header,
      `health-measurements-v1,${participantId},provider-1,2026-01-10T08:00:00Z,Etc/UTC,vo2_max,42.5,ml/kg/min,,,supervised test,Device A`,
      `health-measurements-v1,${participantId},provider-3,2026-01-11T08:00:00Z,Etc/UTC,sleep,7.5,hours,,,wearable,Device C`,
    ].join("\n");
    const replayResult = await importStructuredMeasurements(adminId, { groupId, content: replayContent, correlationId: randomUUID() });
    expect(replayResult).toMatchObject({ importedRows: 1, replayedRows: 1, failedRows: 0, state: "completed" });

    const conflictContent = [
      header,
      `health-measurements-v1,${participantId},provider-1,2026-01-10T08:00:00Z,Etc/UTC,vo2_max,44.0,ml/kg/min,,,supervised test,Device A`,
    ].join("\n");
    const conflict = await importStructuredMeasurements(adminId, { groupId, content: conflictContent, correlationId: randomUUID() });
    expect(conflict).toMatchObject({ importedRows: 0, replayedRows: 0, failedRows: 1, state: "completed_with_errors" });
    const row = await pool.query(`select error_code from import_rows where batch_id = $1`, [conflict.id]);
    expect(row.rows[0].error_code).toBe("idempotency_conflict");
  });

  it("denies an ordinary member before creating an operational batch", async () => {
    const { importStructuredMeasurements } = await import("@/server/services/import-measurements");
    const content = `${header}\nhealth-measurements-v1,${participantId},denied,2026-01-10T08:00:00Z,Etc/UTC,vo2_max,42,ml/kg/min,,,test,Device`;
    await expect(importStructuredMeasurements(ordinaryId, { groupId, content, correlationId: randomUUID() }))
      .rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
  });
});
