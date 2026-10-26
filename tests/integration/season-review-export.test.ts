import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sha256Canonical } from "@/domain/exports/review-bundle";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("season independent-review export", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const adminId = randomUUID();
  const ordinaryId = randomUUID();
  const participantId = randomUUID();
  const configId = randomUUID();
  const seasonId = randomUUID();
  const calculationId = randomUUID();
  const publicationId = randomUUID();

  beforeAll(async () => {
    await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Export Admin', $2, true), ($3, 'Export Member', $4, true)`, [adminId, `export-${randomUUID()}@example.invalid`, ordinaryId, `export-member-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Export Group', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2), ($1, $3)`, [groupId, adminId, ordinaryId]);
    await pool.query(`insert into role_grants (group_id, user_id, role, granted_by) values ($1, $2, 'competition_admin', $2), ($1, $3, 'participant', $2)`, [groupId, adminId, ordinaryId]);
    await pool.query(`insert into participants (id, group_id, alias, time_zone) values ($1, $2, 'Review Participant', 'Etc/UTC')`, [participantId, groupId]);
    await pool.query(`insert into scoring_configs (id, group_id, version, state, rules, rationale, content_hash, approvals, frozen_at, effective_from) values ($1, $2, 'review-v1', 'frozen', '{}'::jsonb, 'Review fixture', $3, '[]'::jsonb, now(), now())`, [configId, groupId, `config-${configId}`]);
    await pool.query(`insert into seasons (id, group_id, name, starts_on, ends_on, baseline_starts_on, baseline_ends_on, endpoint_starts_on, endpoint_ends_on, state, config_id, activated_at, ended_at) values ($1, $2, 'Review Season', '2026-01-01', '2026-03-31', '2026-01-01', '2026-01-14', '2026-03-18', '2026-03-31', 'ended', $3, now(), now())`, [seasonId, groupId, configId]);
    await pool.query(`insert into calculation_runs (id, season_id, input_manifest, input_hash, config_version, reference_version, engine_version, state, cutoff_at, idempotency_key, completed_at) values ($1, $2, '{}'::jsonb, $3, 'review-v1', 'ref-v1', 'engine-v1', 'completed', now(), $4, now())`, [calculationId, seasonId, `input-${calculationId}`, `run-${calculationId}`]);
    await pool.query(`insert into score_snapshots (run_id, participant_id, trace, health_score, improvement_score, overall_score, health_rank, improvement_rank, overall_rank, eligibility) values ($1, $2, $3::jsonb, 80, 70, 76, 1, 1, 1, 'eligible')`, [calculationId, participantId, JSON.stringify({ healthScore: "80", markers: { vo2: { currentScore: "80" } }, evidence: { current: { vo2: { value: "secret-value", selectedIds: ["secret-id"] } } } })]);
    await pool.query(`insert into publications (id, season_id, run_id, sequence, manifest, manifest_hash, reason, published_by, published_at) values ($1, $2, $3, 1, '{}'::jsonb, $4, 'Review publication', $5, now())`, [publicationId, seasonId, calculationId, `publication-${publicationId}`, adminId]);
    await pool.query(`update seasons set current_publication_id = $1 where id = $2`, [publicationId, seasonId]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`update seasons set current_publication_id = null where id = $1`, [seasonId]);
    await pool.query(`delete from publications where season_id = $1`, [seasonId]);
    await pool.query(`delete from score_snapshots where run_id = $1`, [calculationId]);
    await pool.query(`delete from calculation_runs where season_id = $1`, [seasonId]);
    await pool.query(`delete from seasons where id = $1`, [seasonId]);
    await pool.query(`delete from scoring_configs where id = $1`, [configId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from participants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1, $2)`, [adminId, ordinaryId]);
    await pool.end();
  });

  it("exports a recomputable manifest and score trace without embedded source evidence", async () => {
    const { exportSeasonReview } = await import("@/server/services/export-season-review");
    const result = await exportSeasonReview(adminId, { groupId, seasonId, correlationId: randomUUID() }, new Date("2026-10-23T08:00:00Z"));
    expect(result.manifest.contentHash).toBe(sha256Canonical(result.payload));
    expect(result.manifest.sections).toMatchObject({ calculationRuns: 1, publications: 1, snapshots: 1 });
    expect(result.payload.snapshots[0]).toMatchObject({ alias: "Review Participant", healthScore: "80.000000000000000000000000", overallRank: 1, eligibility: "eligible" });
    expect(result.payload.snapshots[0].calculation).toEqual({ healthScore: "80", markers: { vo2: { currentScore: "80" } } });
    expect(JSON.stringify(result)).not.toMatch(/secret-value|secret-id/);
    const audit = await pool.query(`select action, metadata->>'contentHash' content_hash from audit_events where action = 'season_review.exported' and metadata->>'groupId' = $1`, [groupId]);
    expect(audit.rows).toEqual([{ action: "season_review.exported", content_hash: result.manifest.contentHash }]);
  });

  it("denies a member without an export role and cross-group season lookup", async () => {
    const { exportSeasonReview, ReviewExportError } = await import("@/server/services/export-season-review");
    await expect(exportSeasonReview(ordinaryId, { groupId, seasonId, correlationId: randomUUID() })).rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
    await expect(exportSeasonReview(adminId, { groupId, seasonId: randomUUID(), correlationId: randomUUID() })).rejects.toBeInstanceOf(ReviewExportError);
  });
});
