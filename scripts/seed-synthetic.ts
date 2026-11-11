import { createHash } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

if (process.env.APP_DATA_MODE !== "synthetic") throw new Error("Synthetic seeding requires APP_DATA_MODE=synthetic");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

const ids = {
  group: "00000000-0000-4000-8000-000000000001", draftConfig: "00000000-0000-4000-8000-000000000002",
  user: "00000000-0000-4000-8000-000000000010", account: "00000000-0000-4000-8000-000000000011",
  config: "00000000-0000-4000-8000-000000000020", season: "00000000-0000-4000-8000-000000000021",
  run: "00000000-0000-4000-8000-000000000022", publication: "00000000-0000-4000-8000-000000000023",
  measurement: "00000000-0000-4000-8000-000000000024",
};
const email = process.env.SYNTHETIC_TEST_EMAIL ?? "tester@example.invalid";
const password = process.env.SYNTHETIC_TEST_PASSWORD ?? "SyntheticTest123!";
if (password.length < 12) throw new Error("SYNTHETIC_TEST_PASSWORD must be at least 12 characters");
const participantId = (n: number) => `10000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const db = await pool.connect();
  const draftRules = { status: "draft", formula: { selected: "protected", denominator: "20", cappedGain: "20" }, maintenance: { credit: "25", approvedHealthyBands: false }, activationAllowed: false };
  const rules = {
    activation: "simulation_only", activationAllowed: false,
    activeMarkers: ["vo2", "waist_height", "hba1c", "blood_pressure", "body_fat", "sleep"],
    weights: { vo2: "25", waist_height: "20", hba1c: "15", blood_pressure: "15", body_fat: "15", sleep: "10" },
    healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
    referenceVersion: "synthetic-reference-v1", lateEntryRule: "unranked", badgePolicy: { categoryMinimumEligible: 2 },
    evidencePolicy: { sleepMode: "duration-only", waistMaximumDifferenceCm: "1", bodyFatMinimumCount: 3, hba1cTimingToleranceDays: 2 },
  };
  try {
    await db.query("begin");
    await db.query(`insert into groups (id,name,policy_version) values ($1,'Synthetic Friends Group','draft-v0.1') on conflict (id) do update set name=excluded.name,policy_version=excluded.policy_version`, [ids.group]);
    await db.query(`insert into "user" (id,name,email,email_verified) values ($1,'Synthetic Tester',$2,true) on conflict (id) do update set name=excluded.name,email=excluded.email,email_verified=true,updated_at=now()`, [ids.user, email]);
    await db.query(`insert into account (id,account_id,provider_id,user_id,password,updated_at) values ($1,$2::text,'credential',$2::uuid,$3,now()) on conflict (id) do update set password=excluded.password,updated_at=now()`, [ids.account, ids.user, await hashPassword(password)]);
    await db.query(`insert into memberships (group_id,user_id) values ($1,$2) on conflict (group_id,user_id) do update set status='active',removed_at=null`, [ids.group, ids.user]);
    for (const role of ["participant", "reviewer", "competition_admin", "product_owner"]) {
      await db.query(`insert into role_grants (group_id,user_id,role,granted_by) select $1,$2,$3::group_role,$2 where not exists (select 1 from role_grants where group_id=$1 and user_id=$2 and role=$3::group_role and revoked_at is null)`, [ids.group, ids.user, role]);
    }
    await db.query(`insert into scoring_configs (id,group_id,version,state,rules,rationale,content_hash,approvals) values ($1,$2,'draft-synthetic-v0.1','draft',$3::jsonb,'Synthetic development default; not approved for official use',$4,'[]') on conflict (id) do nothing`, [ids.draftConfig, ids.group, JSON.stringify(draftRules), digest(draftRules)]);
    await db.query(`insert into scoring_configs (id,group_id,version,state,rules,rationale,content_hash,approvals,frozen_at,effective_from) values ($1,$2,'simulation-v1','frozen',$3::jsonb,'Synthetic simulation fixture; never valid for official activation',$4,'[]',now(),now()) on conflict (id) do nothing`, [ids.config, ids.group, JSON.stringify(rules), digest(rules)]);
    for (let n = 1; n <= 30; n += 1) {
      await db.query(`insert into participants (id,group_id,user_id,alias,time_zone,privacy_preset,participation_status) values ($1,$2,$3,$4,'Etc/UTC',$5,'active') on conflict (id) do update set user_id=excluded.user_id,alias=excluded.alias`, [participantId(n), ids.group, n === 1 ? ids.user : null, n === 1 ? "Synthetic Tester" : `Synthetic ${n.toString().padStart(2, "0")}`, ["score_rank", "marker_scores", "approved_measurements"][n % 3]]);
    }
    for (const [purpose, decision] of [["participation", "acknowledged"], ["health_data_processing", "granted"], ["evidence_files", "granted"]]) {
      await db.query(`insert into consent_events (participant_id,actor_id,purpose,notice_version,decision) select $1,$2,$3::consent_purpose,'draft-v0.1',$4::consent_decision where not exists (select 1 from consent_events where participant_id=$1 and purpose=$3::consent_purpose and decision=$4::consent_decision)`, [participantId(1), ids.user, purpose, decision]);
    }
    await db.query(`insert into scoring_profiles (participant_id,version,age_band,reference_category,verified_height_cm,effective_from,created_by) values ($1,1,'30-39','synthetic',175,'2026-01-01',$2) on conflict (participant_id,version) do nothing`, [participantId(1), ids.user]);
    const payload = JSON.stringify({ value: "43.2" });
    await db.query(`insert into measurements (id,group_id,participant_id,marker,source,source_event_id,payload_hash,original_payload,original_unit,normalized_payload,normalization_version,intake_flags,captured_at,source_time_zone,method,provenance,created_by,idempotency_key) values ($1,$2,$3,'vo2_max','manual','synthetic-vo2-1',$4,$5::jsonb,'ml/kg/min',$5::jsonb,'synthetic-v1','[]','2026-03-20T08:00:00Z','Etc/UTC','supervised test','report_supported',$6,'synthetic-vo2-1') on conflict (id) do nothing`, [ids.measurement, ids.group, participantId(1), digest(payload), payload, ids.user]);
    await db.query(`insert into seasons (id,group_id,name,mode,starts_on,ends_on,baseline_starts_on,baseline_ends_on,endpoint_starts_on,endpoint_ends_on,state,config_id,activated_at,ended_at) values ($1,$2,'Synthetic Test Season','simulation','2026-01-01','2026-03-31','2026-01-01','2026-01-14','2026-03-18','2026-03-31','ended',$3,now(),now()) on conflict (id) do nothing`, [ids.season, ids.group, ids.config]);
    await db.query(`insert into calculation_runs (id,season_id,input_manifest,input_hash,config_version,reference_version,engine_version,state,cutoff_at,idempotency_key,completed_at) values ($1,$2,'{}',$3,'simulation-v1','synthetic-reference-v1','synthetic-engine-v1','completed',now(),$4,now()) on conflict (id) do nothing`, [ids.run, ids.season, digest(ids.run), `synthetic-run-${ids.run}`]);
    for (let n = 1; n <= 30; n += 1) {
      const health = (94 - n).toFixed(1), improvement = (88 - n * 1.2).toFixed(1), overall = (92 - n * 1.1).toFixed(1);
      const trace = { markers: { vo2: { currentScore: health, rawChange: "4", weightedHealth: health, currentSelectedIds: n === 1 ? [ids.measurement] : [] } }, evidence: { current: { vo2: { score: health, eligibility: "eligible", reasons: [] } } }, reasons: [] };
      await db.query(`insert into score_snapshots (run_id,participant_id,trace,health_score,improvement_score,overall_score,health_rank,improvement_rank,overall_rank,eligibility) values ($1,$2,$3,$4,$5,$6,$7,$7,$7,'eligible') on conflict (run_id,participant_id) do update set trace=excluded.trace,health_score=excluded.health_score,improvement_score=excluded.improvement_score,overall_score=excluded.overall_score,health_rank=excluded.health_rank,improvement_rank=excluded.improvement_rank,overall_rank=excluded.overall_rank`, [ids.run, participantId(n), JSON.stringify(trace), health, improvement, overall, n]);
    }
    await db.query(`insert into publications (id,season_id,run_id,sequence,state,manifest,manifest_hash,reason,published_by,published_at) values ($1,$2,$3,1,'published','{}',$4,'Synthetic test publication',$5,now()) on conflict (id) do nothing`, [ids.publication, ids.season, ids.run, digest(ids.publication), ids.user]);
    await db.query(`update seasons set current_publication_id=$1 where id=$2`, [ids.publication, ids.season]);
    await db.query("commit");
    console.log(`Synthetic fixture ready. Sign in as ${email}; use SYNTHETIC_TEST_PASSWORD or the documented local default.`);
  } catch (error) { await db.query("rollback"); throw error; }
  finally { db.release(); await pool.end(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
