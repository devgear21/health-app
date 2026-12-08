// Only a season's competing roster members are scored, shown, counted and emailed (ADR 0005).
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildPopulation } from "../../scripts/synthetic-population";
import { cleanupGroup, draftRules, openPool, runSimulationSeason, seedPopulation, snapshots, type RunResult, type SeededPopulation } from "../simulation/harness";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("only competing participants are scored", () => {
  const pool = openPool();
  // Golden and Maintainer compete; Shift Worker hasn't replied; High Baseline declined; Late Joiner left.
  const roster = { golden: "competing", maintainer: "competing", "shift-worker": "awaiting_reply", "high-baseline-only": "declined", "late-joiner": "left" } as const;
  let population: SeededPopulation;
  let first: RunResult;
  const idOf = (key: keyof typeof roster) => population.members.find((member) => member.persona.key === key)!.participantId;
  const userOf = (key: keyof typeof roster) => population.members.find((member) => member.persona.key === key)!.userId;
  const emailedParticipants = async (publicationId: string, prefix: string) => (await pool.query<{ key: string }>(
    `select deduplication_key key from outbox where deduplication_key like $1 order by deduplication_key`, [`${prefix}:${publicationId}:participant:%`],
  )).rows.map((row) => row.key.split(":participant:")[1]).sort();

  beforeAll(async () => {
    const personas = buildPopulation(1, 0).filter((persona) => persona.key in roster);
    population = await seedPopulation(pool, "competing-roster", personas);
    first = await runSimulationSeason(population, draftRules, "competing-v1", { keepActive: true, roster: (member) => roster[member.persona.key as keyof typeof roster] });
  }, 120_000);

  afterAll(async () => {
    if (population) await cleanupGroup(pool, population.groupId);
    await pool.end();
  });

  it("calculates snapshots only for competing participants", async () => {
    const scored = (await snapshots(pool, first.runId)).map((row) => row.participant_id).sort();
    expect(scored).toEqual([idOf("golden"), idOf("maintainer")].sort());
  });

  it("publishes the run and emails only competing participants", async () => {
    const { publishCalculation } = await import("@/server/services/publications");
    const publication = await publishCalculation(population.adminId, { groupId: population.groupId, seasonId: first.seasonId, runId: first.runId, reason: "First board", correlationId: randomUUID() }, new Date("2027-04-01T01:00:00Z"));
    expect(await emailedParticipants(publication.id, "publication")).toEqual([idOf("golden"), idOf("maintainer")].sort());
  });

  it("names only competing participants in category awards", async () => {
    const { categoryAwardsForRun } = await import("@/server/services/category-awards");
    const winners = new Set((await categoryAwardsForRun(first.runId, draftRules)).flatMap((award) => award.winners.map((winner) => winner.participantId)));
    // Golden holds an award while competing, so the leaving test below shows it is taken away.
    expect(winners.has(idOf("golden"))).toBe(true);
    expect([...winners].every((id) => id === idOf("golden") || id === idOf("maintainer"))).toBe(true);
  });

  it("still publishes a run when someone leaves between calculation and publication, and drops them from awards and emails", async () => {
    const { requestSeasonCalculation } = await import("@/server/services/request-calculation");
    const { executeCalculationRun } = await import("@/server/jobs/calculation-worker");
    const { replyToRoster } = await import("@/server/services/season-roster");
    const { publishCalculation, unpublishCalculation } = await import("@/server/services/publications");
    const { categoryAwardsForRun } = await import("@/server/services/category-awards");
    const { groupId, adminId } = population;

    const second = await requestSeasonCalculation(adminId, { groupId, seasonId: first.seasonId, cutoffAt: new Date("2027-04-01T02:00:00Z"), correlationId: randomUUID() }, new Date("2027-04-01T02:00:00Z"));
    await executeCalculationRun(second.id, new Date("2027-04-01T02:00:01Z"));
    expect((await snapshots(pool, second.id)).map((row) => row.participant_id).sort()).toEqual([idOf("golden"), idOf("maintainer")].sort());
    await replyToRoster(userOf("golden"), { seasonId: first.seasonId, action: "leave", correlationId: randomUUID() }, new Date("2027-04-01T02:30:00Z"));

    const publication = await publishCalculation(adminId, { groupId, seasonId: first.seasonId, runId: second.id, reason: "Replacement board", correlationId: randomUUID() }, new Date("2027-04-01T03:00:00Z"));
    expect(publication).toMatchObject({ state: "published", sequence: 2 });
    expect(await emailedParticipants(publication.id, "publication")).toEqual([idOf("maintainer")]);
    const winners = (await categoryAwardsForRun(second.id, draftRules)).flatMap((award) => award.winners.map((winner) => winner.participantId));
    expect(winners).not.toContain(idOf("golden"));

    await unpublishCalculation(adminId, { groupId, seasonId: first.seasonId, publicationId: publication.id, reason: "Withdraw", correlationId: randomUUID() }, new Date("2027-04-01T04:00:00Z"));
    expect(await emailedParticipants(publication.id, "publication-withdrawn")).toEqual([idOf("maintainer")]);
  });
});
