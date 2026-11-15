// (a) One full Simulation season, end to end through the services, with scenario and oracle checks.
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { cleanupGroup, draftRules, drainWorker, openPool, runSimulationSeason, seedPopulation, snapshots, toResultRow, type RunResult, type SeededPopulation, type SnapshotRow } from "./harness";
import { invariantViolations } from "./invariants";
import { buildPopulation } from "../../scripts/synthetic-population";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("Simulation run: full season end to end", () => {
  const pool = openPool();
  let population: SeededPopulation;
  let first: RunResult;
  let rows: SnapshotRow[];
  const byKey = (key: string) => {
    const member = population.members.find((candidate) => candidate.persona.key === key)!;
    return rows.find((row) => row.participant_id === member.participantId)!;
  };
  // Postgres numeric comes back as text with trailing zeros ("100.000…"), so compare scores as numbers.
  const scoresOf = (row: SnapshotRow) => ({ health: Number(row.health_score), improvement: Number(row.improvement_score), overall: Number(row.overall_score) });

  beforeAll(async () => {
    population = await seedPopulation(pool, "end-to-end", buildPopulation(20271));
    first = await runSimulationSeason(population, draftRules, "sim-e2e-v1", { keepActive: true });
    rows = await snapshots(pool, first.runId);
  });

  afterAll(async () => {
    if (population) await cleanupGroup(pool, population.groupId);
    await pool.end();
  });

  it("produces one snapshot per active participant", () => {
    expect(rows).toHaveLength(population.members.length);
  });

  it("satisfies every invariant", () => {
    expect(invariantViolations(rows.map(toResultRow), { ...draftRules, healthyBandMinimum: "80" })).toEqual([]);
  });

  it("matches the hand-computed oracle for the golden participant", () => {
    // VO2 80 -> 100 (protected progress 100), every other marker maintained at 100 (credit 25).
    // Improvement = 0.25*100 + 0.75*25 = 43.75; Overall = 0.7*100 + 0.3*43.75 = 83.125.
    expect(byKey("golden").eligibility).toBe("eligible");
    expect(scoresOf(byKey("golden"))).toEqual({ health: 100, improvement: 43.75, overall: 83.125 });
  });

  it("gives maintenance credit only when inside the healthy band at both ends", () => {
    const maintainer = byKey("maintainer");
    expect(scoresOf(maintainer)).toEqual({ health: 100, improvement: 25, overall: 77.5 });
    expect(Object.values(maintainer.trace.markers).every((marker) => marker.maintenanceEligible)).toBe(true);
    const highBaseline = byKey("high-baseline-only");
    expect(highBaseline.eligibility).toBe("eligible");
    expect(Object.values(highBaseline.trace.markers).some((marker) => marker.maintenanceEligible)).toBe(false);
    expect(scoresOf(highBaseline).improvement).toBe(0);
  });

  it("gives tied participants equal ranks on every board", () => {
    const [a, b] = [byKey("tie-a"), byKey("tie-b")];
    expect(a.overall_score).toBe(b.overall_score);
    expect([a.health_rank, a.improvement_rank, a.overall_rank]).toEqual([b.health_rank, b.improvement_rank, b.overall_rank]);
  });

  it("leaves a late joiner and a participant without a scoring profile unranked, with reasons", () => {
    for (const key of ["late-joiner", "no-profile"]) {
      const row = byKey(key);
      expect(row).toMatchObject({ eligibility: "provisional", overall_rank: null, health_score: null });
      expect(row.reason_codes).toContain("vo2:scoring_profile_missing");
    }
  });

  it("scores the correction and never the reading it superseded", () => {
    const row = byKey("correction");
    expect(row.eligibility).toBe("eligible");
    const selected = row.trace.evidence.baseline.vo2!.selectedIds;
    expect(selected).toContain(population.tagged.correctedVo2);
    expect(selected).not.toContain(population.tagged.wrongVo2);
  });

  it("keeps the original of a correction (append-only)", async () => {
    const original = await pool.query(`select id from measurements where id = $1`, [population.tagged.wrongVo2]);
    expect(original.rows).toHaveLength(1);
  });

  it("leaves missing endpoint evidence provisional, never zero", () => {
    const row = byKey("missing-endpoint");
    expect(row).toMatchObject({ eligibility: "provisional", overall_score: null, overall_rank: null });
    expect(row.reason_codes).toContain("sleep:sleep_evidence_missing");
  });

  it("leaves a rejected reading out and the marker provisional", () => {
    const row = byKey("rejected-evidence");
    expect(row.eligibility).toBe("provisional");
    expect(row.reason_codes).toContain("hba1c:hba1c_evidence_missing");
  });

  it("scores shift-work sleep under the duration-only draft policy", () => {
    expect(byKey("shift-worker").eligibility).toBe("eligible");
  });

  it("does not rank a participant who withdrew health-data consent before the cutoff", () => {
    // Expectation set by the tester: withdrawn processing consent should stop scoring.
    const row = byKey("consent-withdrawn");
    expect(row.overall_rank).toBeNull();
  });

  it("observed: a disputed reading is still scored while the dispute is open", () => {
    // Recorded behaviour, not a pass/fail rule: the glossary does not say what an open dispute does to scoring.
    const row = byKey("disputed");
    expect(row.eligibility).toBe("eligible");
    expect(row.trace.evidence.baseline.vo2!.selectedIds).toContain(population.tagged.disputed);
  });

  it("recalculating the same frozen evidence gives identical snapshots", async () => {
    const { requestSeasonCalculation } = await import("@/server/services/request-calculation");
    const { runCalculationOnce } = await import("@/server/jobs/calculation-worker");
    const again = await requestSeasonCalculation(population.adminId, { groupId: population.groupId, seasonId: first.seasonId, cutoffAt: new Date("2027-04-01T06:00:00Z"), correlationId: randomUUID() }, new Date("2027-04-01T06:00:00Z"));
    expect(again.id).not.toBe(first.runId);
    expect(await drainWorker(runCalculationOnce, new Date("2027-04-01T06:00:01Z"))).toBe("completed");
    const strip = (snapshot: SnapshotRow) => ({ ...snapshot, trace: snapshot.trace.markers });
    expect((await snapshots(pool, again.id)).map(strip)).toEqual(rows.map(strip));
  });

  it("publishes, replaces and withdraws the board without losing history", async () => {
    const { publishCalculation, unpublishCalculation } = await import("@/server/services/publications");
    const runs = await pool.query<{ id: string }>(`select id from calculation_runs where season_id = $1 order by created_at`, [first.seasonId]);
    const [firstRunId, secondRunId] = runs.rows.map((row) => row.id);
    const { groupId, adminId } = population;
    const published = await publishCalculation(adminId, { groupId, seasonId: first.seasonId, runId: firstRunId!, reason: "Publish simulation board", correlationId: randomUUID() }, new Date("2027-04-01T07:00:00Z"));
    const replacement = await publishCalculation(adminId, { groupId, seasonId: first.seasonId, runId: secondRunId!, reason: "Replace simulation board", correlationId: randomUUID() }, new Date("2027-04-01T07:05:00Z"));
    expect(replacement).toMatchObject({ sequence: 2, supersedesId: published.id });
    await unpublishCalculation(adminId, { groupId, seasonId: first.seasonId, publicationId: replacement.id, reason: "Withdraw simulation board", correlationId: randomUUID() }, new Date("2027-04-01T07:10:00Z"));
    const history = await pool.query(`select state from publications where season_id = $1 order by sequence`, [first.seasonId]);
    expect(history.rows.map((row) => row.state)).toEqual(["superseded", "unpublished"]);
    expect((await snapshots(pool, firstRunId!)).length).toBe(population.members.length);
  });
});
