import { randomUUID } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("private evidence files", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const ownerId = randomUUID();
  const reviewerId = randomUUID();
  const adminId = randomUUID();
  const peerId = randomUUID();
  const participantId = randomUUID();
  const peerParticipantId = randomUUID();
  let fileId: string;
  let storageKey: string;
  let reportStorageKey: string | undefined;
  const pdfBytes = new TextEncoder().encode("%PDF-1.4\nSynthetic evidence only\n%%EOF");

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified) values
       ($1, 'Synthetic File Owner', $2, true), ($3, 'Synthetic File Reviewer', $4, true),
       ($5, 'Synthetic File Admin', $6, true), ($7, 'Synthetic File Peer', $8, true)`,
      [
        ownerId, `file-owner-${randomUUID()}@example.invalid`,
        reviewerId, `file-reviewer-${randomUUID()}@example.invalid`,
        adminId, `file-admin-${randomUUID()}@example.invalid`,
        peerId, `file-peer-${randomUUID()}@example.invalid`,
      ],
    );
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Private File Test', 'draft-test')`, [groupId]);
    await pool.query(
      `insert into memberships (group_id, user_id) values ($1, $2), ($1, $3), ($1, $4), ($1, $5)`,
      [groupId, ownerId, reviewerId, adminId, peerId],
    );
    await pool.query(
      `insert into role_grants (group_id, user_id, role, granted_by) values
       ($1, $2, 'participant', $3), ($1, $3, 'reviewer', $3),
       ($1, $4, 'competition_admin', $4), ($1, $5, 'participant', $3)`,
      [groupId, ownerId, reviewerId, adminId, peerId],
    );
    await pool.query(
      `insert into participants (id, group_id, user_id, alias, time_zone) values
       ($1, $2, $3, 'File Owner', 'Etc/UTC'), ($4, $2, $5, 'File Peer', 'Etc/UTC')`,
      [participantId, groupId, ownerId, peerParticipantId, peerId],
    );
    await pool.query(
      `insert into consent_events (participant_id, actor_id, purpose, notice_version, decision)
       values ($1, $2, 'health_data_processing', 'draft-v0.1', 'granted')`,
      [participantId, ownerId],
    );
  });

  afterAll(async () => {
    if (storageKey) {
      const { removePrivateFile } = await import("@/server/storage/private-files");
      await removePrivateFile(storageKey);
      if (reportStorageKey) await removePrivateFile(reportStorageKey);
    }
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from evidence_files where group_id = $1`, [groupId]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from consent_events where participant_id in ($1, $2)`, [participantId, peerParticipantId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1, $2, $3, $4)`, [ownerId, reviewerId, adminId, peerId]);
    await pool.end();
  });

  it("requires both health-processing and evidence-file consent", async () => {
    const { storeOwnEvidenceFile } = await import("@/server/services/evidence-files");
    await expect(storeOwnEvidenceFile(ownerId, {
      file: new File([pdfBytes], "report.pdf", { type: "application/pdf" }),
      correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "consent_required" }));
    const count = await pool.query(`select count(*) from evidence_files where group_id = $1`, [groupId]);
    expect(count.rows[0].count).toBe("0");
  });

  it("stores a validated object under a random private key and never exposes the original path", async () => {
    await pool.query(
      `insert into consent_events (participant_id, actor_id, purpose, notice_version, decision)
       values ($1, $2, 'evidence_files', 'draft-v0.1', 'granted')`,
      [participantId, ownerId],
    );
    const { storeOwnEvidenceFile } = await import("@/server/services/evidence-files");
    const created = await storeOwnEvidenceFile(ownerId, {
      file: new File([pdfBytes], "../../private-report.pdf", { type: "application/pdf" }),
      correlationId: randomUUID(),
    });
    fileId = created.id;
    expect(created).toMatchObject({ fileName: "private-report.pdf", mediaType: "application/pdf", byteSize: pdfBytes.byteLength });
    expect(created).not.toHaveProperty("storageKey");

    const row = await pool.query(
      `select storage_key, original_file_name, media_type, byte_size, sha256, state,
       (select count(*) from audit_events where entity_id = $1 and action = 'evidence_file.uploaded') as audits
       from evidence_files where id = $1`,
      [fileId],
    );
    storageKey = row.rows[0].storage_key;
    expect(row.rows[0]).toMatchObject({
      original_file_name: "private-report.pdf", media_type: "application/pdf",
      byte_size: pdfBytes.byteLength, state: "available", audits: "1",
    });
    expect(storageKey).toMatch(/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/);
    expect(storageKey).not.toContain("private-report");
    const storedPath = path.join(process.env.PRIVATE_STORAGE_ROOT!, storageKey);
    expect(await readFile(storedPath)).toEqual(Buffer.from(pdfBytes));
    // Windows has no Unix permission bits (NTFS reports 0666 for any file), so owner-only mode is checked elsewhere.
    if (process.platform !== "win32") expect((await stat(storedPath)).mode & 0o777).toBe(0o600);
  });

  it("counts a reading as verified once a report is attached, without changing the stored reading", async () => {
    const measurementId = randomUUID();
    await pool.query(
      `insert into measurements (id,group_id,participant_id,marker,source,source_event_id,payload_hash,original_payload,original_unit,normalized_payload,normalization_version,captured_at,method,provenance,created_by,idempotency_key)
       values ($1,$2,$3,'hba1c','manual',$4,$5,'{"value":"5.5"}','percent','{"value":"5.5"}','v1',now(),'laboratory','self_reported',$6,$4)`,
      [measurementId, groupId, participantId, `verify:${measurementId}`, "d".repeat(64), ownerId],
    );
    const { verifiedMeasurementIds } = await import("@/server/services/verification");
    expect(await verifiedMeasurementIds([measurementId])).toEqual(new Set());

    const { storeOwnEvidenceFile } = await import("@/server/services/evidence-files");
    const report = await storeOwnEvidenceFile(ownerId, { file: new File([pdfBytes], "lab.pdf", { type: "application/pdf" }), measurementId, correlationId: randomUUID() });
    reportStorageKey = (await pool.query(`select storage_key from evidence_files where id = $1`, [report.id])).rows[0].storage_key;
    expect(await verifiedMeasurementIds([measurementId])).toEqual(new Set([measurementId]));
    expect((await pool.query(`select provenance from measurements where id = $1`, [measurementId])).rows[0].provenance).toBe("self_reported");

    await pool.query(`update evidence_files set state = 'quarantined' where id = $1`, [report.id]);
    expect(await verifiedMeasurementIds([measurementId])).toEqual(new Set());
  });

  it("allows the owner and reviewer but denies a peer and competition administrator", async () => {
    const { loadEvidenceFile } = await import("@/server/services/evidence-files");
    await expect(loadEvidenceFile(ownerId, fileId, randomUUID())).resolves.toMatchObject({ fileName: "private-report.pdf" });
    await expect(loadEvidenceFile(reviewerId, fileId, randomUUID())).resolves.toMatchObject({ fileName: "private-report.pdf" });
    await expect(loadEvidenceFile(peerId, fileId, randomUUID())).rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
    await expect(loadEvidenceFile(adminId, fileId, randomUUID())).rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
    const audits = await pool.query(
      `select action, metadata->>'accessBasis' as basis from audit_events where entity_id = $1 order by revision`,
      [fileId],
    );
    expect(audits.rows).toEqual([
      { action: "evidence_file.uploaded", basis: null },
      { action: "evidence_file.downloaded", basis: "self" },
      { action: "evidence_file.downloaded", basis: "role" },
    ]);
  });

  it("refuses reviewer access while the owner has withdrawn evidence-file consent, but keeps the owner's own access", async () => {
    const { loadEvidenceFile } = await import("@/server/services/evidence-files");
    const downloads = async () => Number((await pool.query(
      `select count(*) from audit_events where entity_id = $1 and action = 'evidence_file.downloaded'`, [fileId],
    )).rows[0].count);
    const decide = (decision: "granted" | "withdrawn", minutesAhead: number) => pool.query(
      `insert into consent_events (participant_id, actor_id, purpose, notice_version, decision, occurred_at)
       values ($1, $2, 'evidence_files', 'draft-v0.1', $3, now() + make_interval(mins => $4))`,
      [participantId, ownerId, decision, minutesAhead],
    );

    await expect(loadEvidenceFile(reviewerId, fileId, randomUUID())).resolves.toMatchObject({ fileName: "private-report.pdf" });

    await decide("withdrawn", 1);
    const before = await downloads();
    await expect(loadEvidenceFile(reviewerId, fileId, randomUUID())).rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
    expect(await downloads()).toBe(before);
    await expect(loadEvidenceFile(ownerId, fileId, randomUUID())).resolves.toMatchObject({ fileName: "private-report.pdf" });

    await decide("granted", 2);
    await expect(loadEvidenceFile(reviewerId, fileId, randomUUID())).resolves.toMatchObject({ fileName: "private-report.pdf" });
  });

  it("fails closed when stored bytes no longer match the database hash", async () => {
    const storedPath = path.join(process.env.PRIVATE_STORAGE_ROOT!, storageKey);
    await writeFile(storedPath, "%PDF-1.4\ntampered\n%%EOF", { mode: 0o600 });
    const { loadEvidenceFile } = await import("@/server/services/evidence-files");
    await expect(loadEvidenceFile(ownerId, fileId, randomUUID())).rejects.toEqual(expect.objectContaining({ code: "not_found" }));
  });
});
