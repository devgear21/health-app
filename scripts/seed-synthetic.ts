// Builds the local synthetic fixture through the real services: participants enter readings, then the daily update is
// replayed over the past days (the real trigger queues each run, the worker scores and auto-publishes it), so the dev
// leaderboard shows what the engine actually produces, with a week and more of history for arrows and graphs.
// It is dated relative to today: the season is live and its baseline window has closed; the tester has a weekly streak
// and an HbA1c test expiring within the week. Only the readings' entry times and the replayed jobs' availability are
// backdated by SQL. A fixture that already exists is kept; set SYNTHETIC_RESEED=1 to rebuild it.
import { randomUUID } from "node:crypto";

import { hashPassword } from "better-auth/crypto";
import pg from "pg";
import type { z } from "zod";

import type { scoringRulesInput } from "@/contracts/seasons";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";

import { fixture, participantId, peerEmail, peerUserId, resetSyntheticFixture } from "./synthetic-fixture";
import { dailyUpdateTimes, demoFriends, demoNextSeason, demoReadings, demoSeason, demoTester } from "./synthetic-demo";
import { randomPersona, rng, type MarkerValues, type Persona } from "./synthetic-population";

if (process.env.APP_DATA_MODE !== "synthetic") throw new Error("Synthetic seeding requires APP_DATA_MODE=synthetic");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

const SEED_VERSION = "synthetic-seed-v4";
const PARTICIPANTS = 30;
const email = process.env.SYNTHETIC_TEST_EMAIL ?? "tester@example.invalid";
const password = process.env.SYNTHETIC_TEST_PASSWORD ?? "SyntheticTest123!";
if (password.length < 12) throw new Error("SYNTHETIC_TEST_PASSWORD must be at least 12 characters");

const startedAt = new Date();
const today = startedAt.toISOString().slice(0, 10);
const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const at = (offset: number) => new Date(`${day(offset)}T00:00:00Z`);
const userOf = (n: number) => (n === 1 ? fixture.tester : peerUserId(n));
// Live, with its baseline window closed; everyone has logged daily for the last few weeks (see synthetic-demo.ts).
const season = demoSeason(today);

const healthy: MarkerValues = { vo2: 50, waistCm: 85, hba1c: 5.2, restingHr: 58, bodyFat: 15, sleepHours: 7.5 };
/** Friends who aren't competing in the demo season, so every roster state can be seen; everyone else competes. */
const notCompeting: Record<number, "awaiting_reply" | "declined" | "left" | undefined> = { 28: "awaiting_reply", 29: "declined", 30: "left" };
/** Friends whose readings leave a marker out, so the board shows an Incomplete and an unranked participant. */
const omitted: Record<number, string> = { 5: "hba1c", 9: "vo2_max" };

function personas(): Persona[] {
  const next = rng(2026);
  return Array.from({ length: PARTICIPANTS }, (_, index) => {
    const n = index + 1;
    if (n === 1) return demoTester;
    if (n === 12) return { key: "maintainer", scenario: "maintainer", ageBand: "30-39", category: "Male", heightCm: 180, baseline: healthy, recent: healthy };
    return randomPersona(`friend-${n}`, next);
  });
}

const rules: z.input<typeof scoringRulesInput> = {
  activation: "simulation_only", activationAllowed: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"], minimumMarkers: 5, requiredMarkers: ["vo2"],
  healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
  referenceVersion: "synthetic-ref-v1", lateEntryRule: "unranked",
  evidencePolicy: { sleepMode: "combined" },
  evidenceRules: defaultEvidenceRules(),
  healthyBands: { vo2: { minimum: "80" }, waist_height: { minimum: "80" }, hba1c: { minimum: "80" }, resting_heart_rate: { minimum: "80" }, body_fat: { minimum: "80" }, sleep: { minimum: "80" } },
};

async function createIdentities(pool: pg.Pool, people: Persona[]) {
  const db = await pool.connect();
  try {
    await db.query("begin");
    await resetSyntheticFixture(db);
    await db.query(`insert into groups (id,name,policy_version) values ($1,'Synthetic Friends Group','draft-v0.1')`, [fixture.group]);
    await db.query(`insert into "user" (id,name,email,email_verified) values ($1,'Synthetic Tester',$2,true)`, [fixture.tester, email]);
    await db.query(`insert into account (id,account_id,provider_id,user_id,password,updated_at) values ($1,$2::text,'credential',$2::uuid,$3,now())`, [fixture.testerAccount, fixture.tester, await hashPassword(password)]);
    for (const [index] of people.entries()) {
      const n = index + 1;
      const userId = userOf(n);
      if (n > 1) await db.query(`insert into "user" (id,name,email,email_verified) values ($1,$2,$3,true)`, [userId, `Synthetic ${String(n).padStart(2, "0")}`, peerEmail(n)]);
      await db.query(`insert into memberships (group_id,user_id) values ($1,$2)`, [fixture.group, userId]);
      await db.query(`insert into role_grants (group_id,user_id,role,granted_by) values ($1,$2,'participant',$3)`, [fixture.group, userId, fixture.tester]);
      await db.query(`insert into participants (id,group_id,user_id,alias,time_zone,privacy_preset,participation_status) values ($1,$2,$3,$4,'Etc/UTC',$5,'active')`,
        [participantId(n), fixture.group, userId, n === 1 ? "Synthetic Tester" : `Synthetic ${String(n).padStart(2, "0")}`, ["score_rank", "marker_scores", "approved_measurements"][n % 3]]);
    }
    for (const role of ["reviewer", "competition_admin", "product_owner"]) {
      await db.query(`insert into role_grants (group_id,user_id,role,granted_by) values ($1,$2,$3::group_role,$2)`, [fixture.group, fixture.tester, role]);
    }
    await db.query("commit");
  } catch (error) { await db.query("rollback"); throw error; }
  finally { db.release(); }
}

async function enterReadings(pool: pg.Pool, people: Persona[]) {
  const { createScoringProfile } = await import("@/server/services/scoring-profiles");
  const { recordOwnConsent } = await import("@/server/services/profile-settings");
  const { submitOwnMeasurement } = await import("@/server/services/submit-measurement");
  const { recordEvidenceReview } = await import("@/server/services/review-evidence");
  const { storeOwnEvidenceFile } = await import("@/server/services/evidence-files");
  const testerHba1c: string[] = [];
  for (const [index, persona] of people.entries()) {
    const n = index + 1;
    const userId = userOf(n);
    await recordOwnConsent(userId, { purpose: "participation", decision: "acknowledged" }, at(-90));
    await recordOwnConsent(userId, { purpose: "health_data_processing", decision: "granted" }, at(-90));
    if (n === 1) await recordOwnConsent(userId, { purpose: "evidence_files", decision: "granted" }, at(-90));
    await createScoringProfile(fixture.tester, {
      groupId: fixture.group, participantId: participantId(n), ageBand: persona.ageBand, referenceCategory: persona.category,
      verifiedHeightCm: persona.heightCm.toFixed(1), reason: "Synthetic profile", correlationId: randomUUID(),
    }, at(-90));
    // The tester's only HbA1c is their baseline test, so it expires within the week and the home screen warns about it.
    for (const [readingIndex, spec] of demoReadings(persona, season, today, n === 1 ? { letExpire: "hba1c" } : {}).entries()) {
      if (spec.measurement.marker === omitted[n] || Date.parse(spec.submittedAt) > startedAt.getTime()) continue;
      const created = await submitOwnMeasurement(userId, {
        measurement: spec.measurement as never, capturedAt: spec.capturedAt, sourceTimeZone: "UTC",
        method: spec.method, deviceModel: spec.deviceModel, sourceEventId: `${persona.key}-${readingIndex}`, correlationId: randomUUID(),
      });
      // Entered shortly after it was taken, not all today: daily runs only see readings entered by their cutoff, and the weekly streak counts entry weeks.
      await pool.query(`update measurements set created_at=$2 where id=$1 and group_id=$3`, [created.id, spec.submittedAt, fixture.group]);
      if (n === 1 && spec.measurement.marker === "hba1c") testerHba1c.push(created.id);
    }
  }
  // Review by exception: only readings flagged at entry wait for a reviewer, as in real use.
  const flagged = await pool.query<{ id: string }>(`select id from measurements where group_id=$1 and intake_flags <> '[]'::jsonb`, [fixture.group]);
  for (const row of flagged.rows) {
    await recordEvidenceReview(fixture.tester, { groupId: fixture.group, measurementId: row.id, decision: "eligible", reason: "Synthetic review of a flagged reading", correlationId: randomUUID() });
  }
  // The tester's lab reports make their HbA1c readings Verified.
  const report = new TextEncoder().encode("%PDF-1.4\nSynthetic lab report\n%%EOF");
  for (const measurementId of testerHba1c) {
    await storeOwnEvidenceFile(fixture.tester, { file: new File([report], "lab-report.pdf", { type: "application/pdf" }), measurementId, correlationId: randomUUID() });
  }
  return flagged.rows.length;
}

/** Offers everyone a place in the demo season before it starts; most accept, and a few are left awaiting, declined or left. */
async function fillRoster(seasonId: string) {
  const { addToRoster, replyToRoster } = await import("@/server/services/season-roster");
  await addToRoster(fixture.tester, { groupId: fixture.group, seasonId, participantIds: "everyone", correlationId: randomUUID() }, at(-89));
  for (let n = 1; n <= PARTICIPANTS; n += 1) {
    const state = notCompeting[n] ?? "competing";
    const replies = state === "competing" ? ["accept"] as const : state === "declined" ? ["decline"] as const : state === "left" ? ["accept", "leave"] as const : [];
    for (const action of replies) await replyToRoster(userOf(n), { seasonId, action, correlationId: randomUUID() }, at(-89));
  }
}

/** A few friendships, plus one open request to the tester and one from them (see demoFriends). */
async function makeFriends() {
  const { friendAction } = await import("@/server/services/friends");
  const send = (from: number, to: number) => friendAction(userOf(from), { participantId: participantId(to), action: "send", correlationId: randomUUID() }, at(-30));
  for (const [from, to] of demoFriends.friendships) {
    await send(from, to);
    await friendAction(userOf(to), { participantId: participantId(from), action: "accept", correlationId: randomUUID() }, at(-29));
  }
  for (const { from, to } of demoFriends.openRequests) await send(from, to);
  return demoFriends.friendships.length;
}

/** The next season, still a draft: the admin has added everyone, and no one has answered yet, so the tester sees its roster notice. */
async function draftNextSeason(configId: string) {
  const { createSeason } = await import("@/server/services/season-lifecycle");
  const { addToRoster } = await import("@/server/services/season-roster");
  const next = demoNextSeason(today);
  const created = await createSeason(fixture.tester, {
    groupId: fixture.group, configId, name: "Synthetic Season 2", startsOn: next.startsOn, endsOn: next.endsOn,
    baselineStartsOn: next.baseline.startsOn, baselineEndsOn: next.baseline.endsOn, correlationId: randomUUID(),
  });
  await addToRoster(fixture.tester, { groupId: fixture.group, seasonId: created.id, participantIds: "everyone", correlationId: randomUUID() }, startedAt);
}

/**
 * Replays the daily update over the past days through the real trigger and worker: each day "what's due" queues that
 * day's run, the worker scores it and publishes it as the daily-update service, and expiry notices are stored. This
 * gives a week and more of publications, so movement arrows and graphs have history. Returns how many were published, and the config the next season reuses.
 */
async function replayDailyUpdates(pool: pg.Pool) {
  const { activateSeason, createScoringConfig, createSeason, freezeScoringConfig } = await import("@/server/services/season-lifecycle");
  const { runDailyUpdateOnce } = await import("@/server/jobs/daily-update");
  const { runCalculationOnce } = await import("@/server/jobs/calculation-worker");
  const groupId = fixture.group;
  const config = await createScoringConfig(fixture.tester, { groupId, version: SEED_VERSION, rules, rationale: "Synthetic season scored by the real engine", correlationId: randomUUID() });
  await freezeScoringConfig(fixture.tester, { groupId, configId: config.id, effectiveFrom: at(-88), reason: "Synthetic season", correlationId: randomUUID() }, at(-88));
  const created = await createSeason(fixture.tester, {
    groupId, configId: config.id, name: "Synthetic Season", startsOn: season.startsOn, endsOn: season.endsOn,
    baselineStartsOn: season.baseline.startsOn, baselineEndsOn: season.baseline.endsOn, correlationId: randomUUID(),
  });
  await fillRoster(created.id);
  await activateSeason(fixture.tester, { groupId, seasonId: created.id, reason: "Synthetic season", correlationId: randomUUID() }, new Date(`${season.startsOn}T00:00:00Z`));
  for (const time of dailyUpdateTimes(today, startedAt)) {
    const { queued, failed } = await runDailyUpdateOnce(time, { groupId });
    if (failed) throw new Error(`daily update at ${time.toISOString()} failed for ${failed} item(s)`);
    if (!queued) continue;
    // Jobs become available when they are inserted (now); make this one available at the replayed time so the worker
    // completes and publishes it then, and "this week" compares against the publication from seven days earlier.
    await pool.query(`update jobs set available_at=$1 where type='season_calculation' and state='pending' and payload->>'runId' in (select id::text from calculation_runs where season_id=$2)`, [time, created.id]);
    const workerTime = new Date(time.getTime() + 5 * 60_000);
    let outcome = "idle";
    for (let attempt = 0; attempt < 5 && outcome !== "completed" && outcome !== "failed"; attempt += 1) outcome = await runCalculationOnce({ now: workerTime });
    if (outcome !== "completed") throw new Error(`synthetic daily calculation at ${time.toISOString()} did not complete: ${outcome}`);
  }
  const published = await pool.query(`select count(*)::int as count from publications where season_id=$1`, [created.id]);
  return { published: published.rows[0].count as number, configId: config.id };
}

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const existing = await pool.query(`select 1 from scoring_configs where group_id=$1 and version=$2`, [fixture.group, SEED_VERSION]);
    if (existing.rowCount && process.env.SYNTHETIC_RESEED !== "1") {
      console.log(`Synthetic fixture already present. Sign in as ${email}. Set SYNTHETIC_RESEED=1 to rebuild it with today's dates.`);
      return;
    }
    const people = personas();
    await createIdentities(pool, people);
    const reviewed = await enterReadings(pool, people);
    const { published, configId } = await replayDailyUpdates(pool);
    const friendships = await makeFriends();
    await draftNextSeason(configId);
    console.log(`Synthetic fixture ready: ${people.length} participants scored by the engine (${reviewed} flagged readings reviewed), ${published} daily publications, ${friendships} friendships and a draft next season awaiting replies. Sign in as ${email}; use SYNTHETIC_TEST_PASSWORD or the documented local default.`);
  } finally { await pool.end(); }
  // The services keep their own database pool open.
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => { console.error(error); process.exit(1); });
