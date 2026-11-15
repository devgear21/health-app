// Builds the local synthetic fixture through the real services: participants enter readings, the calculation worker scores
// the season and the result is published, so the dev leaderboard shows what the engine actually produces.
// It is dated relative to today, so the season is live. A fixture that already exists is kept; set SYNTHETIC_RESEED=1 to rebuild it.
import { randomUUID } from "node:crypto";

import { hashPassword } from "better-auth/crypto";
import pg from "pg";
import type { z } from "zod";

import type { scoringRulesInput } from "@/contracts/seasons";

import { fixture, participantId, peerEmail, peerUserId, resetSyntheticFixture } from "./synthetic-fixture";
import { randomPersona, readingsFor, rng, type MarkerValues, type Persona } from "./synthetic-population";

if (process.env.APP_DATA_MODE !== "synthetic") throw new Error("Synthetic seeding requires APP_DATA_MODE=synthetic");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

const SEED_VERSION = "synthetic-seed-v2";
const PARTICIPANTS = 30;
const email = process.env.SYNTHETIC_TEST_EMAIL ?? "tester@example.invalid";
const password = process.env.SYNTHETIC_TEST_PASSWORD ?? "SyntheticTest123!";
if (password.length < 12) throw new Error("SYNTHETIC_TEST_PASSWORD must be at least 12 characters");

const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
const day = (offset: number) => new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
const at = (offset: number) => new Date(`${day(offset)}T00:00:00Z`);
// A 90-day season that is ten days from its end: the baseline window was at the start, the endpoint window is the last two weeks.
const season = {
  startsOn: day(-80), endsOn: day(10),
  baseline: { startsOn: day(-80), endsOn: day(-67) },
  endpoint: { startsOn: day(-13), endsOn: day(0) },
};

const tester: Persona = {
  key: "tester", scenario: "random", ageBand: "30-39", category: "Male", heightCm: 180,
  baseline: { vo2: 38, waistCm: 95, hba1c: 5.8, systolic: 132, diastolic: 84, bodyFat: 22, sleepHours: 6.4 },
  endpoint: { vo2: 42, waistCm: 91, hba1c: 5.5, systolic: 124, diastolic: 80, bodyFat: 20, sleepHours: 7.2 },
};
const healthy: MarkerValues = { vo2: 50, waistCm: 85, hba1c: 5.2, systolic: 115, diastolic: 75, bodyFat: 15, sleepHours: 7.5 };
/** Friends whose readings leave a marker out, so the board shows an Incomplete and an unranked participant. */
const omitted: Record<number, string> = { 5: "hba1c", 9: "vo2_max" };

function personas(): Persona[] {
  const next = rng(2026);
  return Array.from({ length: PARTICIPANTS }, (_, index) => {
    const n = index + 1;
    if (n === 1) return tester;
    if (n === 12) return { key: "maintainer", scenario: "maintainer", ageBand: "30-39", category: "Male", heightCm: 180, baseline: healthy, endpoint: healthy };
    return randomPersona(`friend-${n}`, next);
  });
}

const rules: z.input<typeof scoringRulesInput> = {
  activation: "simulation_only", activationAllowed: false,
  weights: { vo2: "25", waist_height: "20", hba1c: "15", blood_pressure: "15", body_fat: "15", sleep: "10" },
  activeMarkers: ["vo2", "waist_height", "hba1c", "blood_pressure", "body_fat", "sleep"], minimumMarkers: 5, requiredMarkers: ["vo2"],
  healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
  referenceVersion: "synthetic-ref-v1", lateEntryRule: "unranked",
  evidencePolicy: { sleepMode: "combined", waistMaximumDifferenceCm: "1", bodyFatMinimumCount: 3, hba1cTimingToleranceDays: 2 },
  healthyBands: { vo2: { minimum: "80" }, waist_height: { minimum: "80" }, hba1c: { minimum: "80" }, blood_pressure: { minimum: "80" }, body_fat: { minimum: "80" }, sleep: { minimum: "80" } },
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
      const userId = n === 1 ? fixture.tester : peerUserId(n);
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
    const userId = n === 1 ? fixture.tester : peerUserId(n);
    await recordOwnConsent(userId, { purpose: "participation", decision: "acknowledged" }, at(-90));
    await recordOwnConsent(userId, { purpose: "health_data_processing", decision: "granted" }, at(-90));
    if (n === 1) await recordOwnConsent(userId, { purpose: "evidence_files", decision: "granted" }, at(-90));
    await createScoringProfile(fixture.tester, {
      groupId: fixture.group, participantId: participantId(n), ageBand: persona.ageBand, referenceCategory: persona.category,
      verifiedHeightCm: persona.heightCm.toFixed(1), reason: "Synthetic profile", correlationId: randomUUID(),
    }, at(-90));
    for (const [readingIndex, spec] of readingsFor(persona, season).entries()) {
      if (spec.measurement.marker === omitted[n]) continue;
      const created = await submitOwnMeasurement(userId, {
        measurement: spec.measurement as never, capturedAt: spec.capturedAt, sourceTimeZone: "UTC",
        method: spec.method, deviceModel: spec.deviceModel, sourceEventId: `${persona.key}-${readingIndex}`, correlationId: randomUUID(),
      });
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

async function scoreAndPublish() {
  const { activateSeason, createScoringConfig, createSeason, freezeScoringConfig } = await import("@/server/services/season-lifecycle");
  const { requestSeasonCalculation } = await import("@/server/services/request-calculation");
  const { publishCalculation } = await import("@/server/services/publications");
  const { runCalculationOnce } = await import("@/server/jobs/calculation-worker");
  const groupId = fixture.group;
  const config = await createScoringConfig(fixture.tester, { groupId, version: SEED_VERSION, rules, rationale: "Synthetic season scored by the real engine", correlationId: randomUUID() });
  await freezeScoringConfig(fixture.tester, { groupId, configId: config.id, effectiveFrom: at(-85), reason: "Synthetic season", correlationId: randomUUID() }, at(-85));
  const created = await createSeason(fixture.tester, {
    groupId, configId: config.id, name: "Synthetic Season", startsOn: season.startsOn, endsOn: season.endsOn,
    baselineStartsOn: season.baseline.startsOn, baselineEndsOn: season.baseline.endsOn,
    endpointStartsOn: season.endpoint.startsOn, endpointEndsOn: season.endpoint.endsOn, correlationId: randomUUID(),
  });
  await activateSeason(fixture.tester, { groupId, seasonId: created.id, reason: "Synthetic season", correlationId: randomUUID() }, at(-80));
  const now = new Date();
  const run = await requestSeasonCalculation(fixture.tester, { groupId, seasonId: created.id, cutoffAt: now, correlationId: randomUUID() }, now);
  let outcome = "idle";
  for (let attempt = 0; attempt < 5 && outcome !== "completed" && outcome !== "failed"; attempt += 1) outcome = await runCalculationOnce({ now: new Date(Date.now() + 1000) });
  if (outcome !== "completed") throw new Error(`synthetic calculation did not complete: ${outcome}`);
  await publishCalculation(fixture.tester, { groupId, seasonId: created.id, runId: run.id, reason: "Synthetic season update", correlationId: randomUUID() });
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
    await scoreAndPublish();
    console.log(`Synthetic fixture ready: ${people.length} participants scored by the engine (${reviewed} flagged readings reviewed). Sign in as ${email}; use SYNTHETIC_TEST_PASSWORD or the documented local default.`);
  } finally { await pool.end(); }
  // The services keep their own database pool open.
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => { console.error(error); process.exit(1); });
