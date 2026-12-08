import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

const baseRules = {
  activation: "simulation_only" as const,
  activationAllowed: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"] as Array<"vo2" | "waist_height" | "hba1c" | "resting_heart_rate" | "body_fat" | "sleep">,
  healthShare: "70",
  improvementShare: "30",
  progressMode: "protected" as const,
  progressGap: "20",
  maintenanceCredit: "25",
  referenceVersion: "synthetic-ref-v1",
  lateEntryRule: "unranked" as const,
  evidencePolicy: {
    sleepMode: "duration-only" as const,
    waistMaximumDifferenceCm: "1",
    bodyFatMinimumCount: 3,
    hba1cTimingToleranceDays: 2,
  },
  healthyBands: {
    vo2: { minimum: "80" },
    waist_height: { minimum: "80" },
    hba1c: { minimum: "80" },
    resting_heart_rate: { minimum: "80" },
    body_fat: { minimum: "80" },
    sleep: { minimum: "80" },
  },
};

run.sequential("season and configuration lifecycle", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const adminId = randomUUID();
  const ownerId = randomUUID();
  const participantId = randomUUID();
  let configId: string;
  let seasonId: string;

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id,name,email,email_verified) values ($1,'Season Admin',$2,true),($3,'Product Owner',$4,true)`,
      [adminId, `season-admin-${randomUUID()}@example.invalid`, ownerId, `season-owner-${randomUUID()}@example.invalid`],
    );
    await pool.query(`insert into groups (id,name,policy_version) values ($1,'Season Test','draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id,user_id) values ($1,$2),($1,$3)`, [groupId, adminId, ownerId]);
    await pool.query(
      `insert into role_grants (group_id,user_id,role,granted_by) values ($1,$2,'competition_admin',$2),($1,$3,'product_owner',$3)`,
      [groupId, adminId, ownerId],
    );
    await pool.query(`insert into participants (id,group_id,user_id,alias,time_zone) values ($1,$2,$3,'Season Tester','UTC')`, [participantId, groupId, adminId]);
    await pool.query(`insert into scoring_profiles (participant_id,version,age_band,reference_category,verified_height_cm,effective_from,created_by) values ($1,1,'20-29','Male',180,'2027-01-01T00:00:00Z',$2)`, [participantId, ownerId]);
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from audit_events where entity_type = 'season' and entity_id in (select id from seasons where group_id = $1)`, [groupId]);
    await pool.query(`delete from audit_events where entity_type = 'calculation_run' and entity_id in (select id from calculation_runs where season_id in (select id from seasons where group_id = $1))`, [groupId]);
    await pool.query(`delete from audit_events where entity_type = 'publication' and entity_id in (select id from publications where season_id in (select id from seasons where group_id = $1))`, [groupId]);
    await pool.query(`delete from jobs where type = 'season_calculation' and payload->>'runId' in (select id::text from calculation_runs where season_id in (select id from seasons where group_id = $1))`, [groupId]);
    await pool.query(`delete from badge_awards where run_id in (select id from calculation_runs where season_id in (select id from seasons where group_id = $1))`, [groupId]);
    await pool.query(`delete from score_snapshots where run_id in (select id from calculation_runs where season_id in (select id from seasons where group_id = $1))`, [groupId]);
    await pool.query(`update seasons set current_publication_id = null where group_id = $1`, [groupId]);
    await pool.query(`delete from outbox where deduplication_key in (select 'publication:' || id::text || ':participant:' || $2::text from publications where season_id in (select id from seasons where group_id = $1)) or deduplication_key in (select 'publication-withdrawn:' || id::text || ':participant:' || $2::text from publications where season_id in (select id from seasons where group_id = $1))`, [groupId, participantId]);
    await pool.query(`delete from publications where season_id in (select id from seasons where group_id = $1)`, [groupId]);
    await pool.query(`delete from calculation_runs where season_id in (select id from seasons where group_id = $1)`, [groupId]);
    await pool.query(`delete from roster_places where season_id in (select id from seasons where group_id = $1)`, [groupId]);
    await pool.query(`delete from seasons where group_id = $1`, [groupId]);
    await pool.query(`delete from scoring_configs where group_id = $1`, [groupId]);
    await pool.query(`delete from scoring_profiles where participant_id = $1`, [participantId]);
    await pool.query(`delete from participants where id = $1`, [participantId]);
    await pool.query(`delete from role_grants where group_id = $1`, [groupId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id in ($1,$2)`, [adminId, ownerId]);
    await pool.end();
  });

  it("creates and freezes a validated simulation configuration", async () => {
    const { createScoringConfig, freezeScoringConfig } = await import("@/server/services/season-lifecycle");
    const created = await createScoringConfig(adminId, {
      groupId, version: "simulation-v1", rules: baseRules,
      rationale: "Synthetic 90-day season configuration", correlationId: randomUUID(),
    });
    configId = created.id;
    expect(created).toMatchObject({ state: "draft", version: "simulation-v1" });
    const frozen = await freezeScoringConfig(adminId, {
      groupId, configId, effectiveFrom: new Date("2027-01-01T00:00:00Z"),
      reason: "Freeze for deterministic simulation", correlationId: randomUUID(),
    }, new Date("2026-10-23T12:00:00Z"));
    expect(frozen).toMatchObject({ state: "frozen", frozenAt: new Date("2026-10-23T12:00:00Z") });
    await expect(freezeScoringConfig(adminId, {
      groupId, configId, effectiveFrom: new Date("2027-01-01T00:00:00Z"), reason: "No in-place refreeze", correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "not_draft" }));
  });

  it("creates and activates one 90-day simulation season with a fixed baseline window", async () => {
    const { activateSeason, createSeason } = await import("@/server/services/season-lifecycle");
    const created = await createSeason(adminId, {
      groupId, configId, name: "Synthetic Q1 2027", startsOn: "2027-01-01", endsOn: "2027-03-31",
      baselineStartsOn: "2027-01-01", baselineEndsOn: "2027-01-07", correlationId: randomUUID(),
    });
    seasonId = created.id;
    // Only competing roster members are scored.
    await pool.query(`insert into roster_places (season_id,participant_id,state,added_by,added_at,state_changed_at) values ($1,$2,'competing',$3,now(),now())`, [seasonId, participantId, adminId]);
    expect(created).toMatchObject({ state: "draft", mode: "simulation" });
    const activated = await activateSeason(adminId, {
      groupId, seasonId, reason: "Start synthetic calculation window", correlationId: randomUUID(),
    }, new Date("2027-01-01T00:00:00Z"));
    expect(activated).toEqual({ id: seasonId, state: "active", activatedAt: new Date("2027-01-01T00:00:00Z") });

    const second = await createSeason(adminId, {
      groupId, configId, name: "Second Active Simulation", startsOn: "2027-04-01", endsOn: "2027-06-29",
      baselineStartsOn: "2027-04-01", baselineEndsOn: "2027-04-07", correlationId: randomUUID(),
    });
    await expect(activateSeason(adminId, {
      groupId, seasonId: second.id, reason: "Must not overlap active lifecycle", correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "active_season_exists" }));
  });

  it("queues an idempotent calculation from immutable season inputs", async () => {
    const { requestSeasonCalculation } = await import("@/server/services/request-calculation");
    const request = {
      groupId, seasonId, cutoffAt: new Date("2027-03-31T23:59:59Z"), correlationId: randomUUID(),
    };
    const first = await requestSeasonCalculation(adminId, request, new Date("2027-04-01T00:00:00Z"));
    const repeated = await requestSeasonCalculation(adminId, { ...request, correlationId: randomUUID() }, new Date("2027-04-01T00:00:00Z"));
    expect(first).toMatchObject({ state: "pending", idempotent: false });
    expect(repeated).toMatchObject({ id: first.id, inputHash: first.inputHash, idempotent: true });
    const persisted = await pool.query(`select input_manifest, input_hash from calculation_runs where id = $1`, [first.id]);
    expect(persisted.rows[0].input_manifest).toMatchObject({
      seasonId, groupId, configVersion: "simulation-v1", referenceVersion: "synthetic-ref-v1", engineVersion: "m6-goalposts",
    });
    expect(persisted.rows[0].input_hash).toBe(first.inputHash);
    const queued = await pool.query(`select type, payload from jobs where payload->>'runId' = $1`, [first.id]);
    expect(queued.rows).toEqual([{ type: "season_calculation", payload: { runId: first.id } }]);

    const { runCalculationOnce } = await import("@/server/jobs/calculation-worker");
    expect(await runCalculationOnce({ now: new Date("2027-04-01T00:00:01Z") })).toBe("completed");
    const snapshot = await pool.query(`select eligibility, health_score, overall_rank, reason_codes, trace from score_snapshots where run_id = $1 and participant_id = $2`, [first.id, participantId]);
    expect(snapshot.rows[0]).toMatchObject({ eligibility: "provisional", health_score: null, overall_rank: null });
    expect(snapshot.rows[0].reason_codes).toContain("vo2:vo2_evidence_missing");
    expect(snapshot.rows[0].trace.evidence.current.vo2).toMatchObject({ eligibility: "provisional", reasons: ["vo2_evidence_missing"] });
    const completed = await pool.query(`select state, completed_at from calculation_runs where id = $1`, [first.id]);
    expect(completed.rows[0]).toMatchObject({ state: "completed" });
    expect(completed.rows[0].completed_at).not.toBeNull();

    const { publishCalculation, unpublishCalculation } = await import("@/server/services/publications");
    const firstPublication = await publishCalculation(adminId, { groupId, seasonId, runId: first.id, reason: "Publish complete simulation snapshot", correlationId: randomUUID() }, new Date("2027-04-01T00:01:00Z"));
    expect(firstPublication).toMatchObject({ state: "published", sequence: 1, supersedesId: null });

    const replacementRun = await requestSeasonCalculation(adminId, { groupId, seasonId, cutoffAt: new Date("2027-04-01T00:02:00Z"), correlationId: randomUUID() }, new Date("2027-04-01T00:03:00Z"));
    expect(await runCalculationOnce({ now: new Date("2027-04-01T00:04:00Z") })).toBe("completed");
    const replacement = await publishCalculation(adminId, { groupId, seasonId, runId: replacementRun.id, reason: "Replace after a later deterministic cutoff", correlationId: randomUUID() }, new Date("2027-04-01T00:05:00Z"));
    expect(replacement).toMatchObject({ state: "published", sequence: 2, supersedesId: firstPublication.id });
    const replaced = await pool.query(`select state from publications where id = $1`, [firstPublication.id]);
    expect(replaced.rows[0]).toEqual({ state: "superseded" });

    const unpublished = await unpublishCalculation(adminId, { groupId, seasonId, publicationId: replacement.id, reason: "Withdraw simulation board for review", correlationId: randomUUID() }, new Date("2027-04-01T00:06:00Z"));
    expect(unpublished).toMatchObject({ state: "unpublished" });
    const seasonPublication = await pool.query(`select current_publication_id from seasons where id = $1`, [seasonId]);
    expect(seasonPublication.rows[0]).toEqual({ current_publication_id: null });
    const notifications = await pool.query(`select type, text_body from outbox where recipient_email like 'season-admin-%@example.invalid' and type like 'season_publication%' order by created_at`);
    expect(notifications.rows).toHaveLength(3);
    expect(notifications.rows.every((row) => !/score|rank|measurement|hba1c|vo2/i.test(row.text_body))).toBe(true);
    const { endSeason } = await import("@/server/services/season-lifecycle");
    const ended = await endSeason(adminId, { groupId, seasonId, reason: "Close completed simulation", correlationId: randomUUID() }, new Date("2027-04-01T00:07:00Z"));
    expect(ended).toEqual({ id: seasonId, state: "ended", endedAt: new Date("2027-04-01T00:07:00Z") });
    await expect(endSeason(adminId, { groupId, seasonId, reason: "Cannot end twice", correlationId: randomUUID() })).rejects.toEqual(expect.objectContaining({ code: "not_active" }));
  });

  it("keeps official activation disabled even after product-owner approval", async () => {
    const { approveScoringConfig, createScoringConfig, freezeScoringConfig } = await import("@/server/services/season-lifecycle");
    const official = await createScoringConfig(ownerId, {
      groupId, version: "official-blocked-v1", rules: { ...baseRules, activation: "official", activationAllowed: true },
      rationale: "Exercise the launch gate without enabling it", correlationId: randomUUID(),
    });
    await approveScoringConfig(ownerId, { groupId, configId: official.id, reason: "Synthetic approval only", correlationId: randomUUID() });
    await expect(freezeScoringConfig(ownerId, {
      groupId, configId: official.id, effectiveFrom: new Date("2027-01-01T00:00:00Z"), reason: "Must remain blocked", correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "official_activation_disabled" }));
    const stored = await pool.query(`select state, frozen_at, effective_from from scoring_configs where id = $1`, [official.id]);
    expect(stored.rows[0]).toEqual({ state: "draft", frozen_at: null, effective_from: null });
  });

  it("rejects invalid or draft season inputs before persistence", async () => {
    const { createScoringConfig, createSeason } = await import("@/server/services/season-lifecycle");
    const draft = await createScoringConfig(adminId, {
      groupId, version: "draft-next-v1", rules: baseRules, rationale: "Next simulation draft", correlationId: randomUUID(),
    });
    await expect(createSeason(adminId, {
      groupId, configId: draft.id, name: "Draft Config Season", startsOn: "2028-01-01", endsOn: "2028-03-31",
      baselineStartsOn: "2028-01-01", baselineEndsOn: "2028-01-07", correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "not_frozen" }));
    await expect(createSeason(adminId, {
      groupId, configId, name: "Invalid Windows", startsOn: "2028-01-01", endsOn: "2028-03-31",
      baselineStartsOn: "2028-01-01", baselineEndsOn: "2028-03-31", correlationId: randomUUID(),
    })).rejects.toEqual(expect.objectContaining({ code: "invalid_windows" }));
  });
});
