import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";

import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const databaseUrl = process.env.MIGRATION_DATABASE_URL;
if (!databaseUrl) throw new Error("MIGRATION_DATABASE_URL is required for browser tests");

const pool = new pg.Pool({ connectionString: databaseUrl });
const fixture = {
  groupId: randomUUID(),
  userId: randomUUID(),
  participantId: randomUUID(),
  peerParticipantId: randomUUID(),
  accountId: randomUUID(),
  configId: randomUUID(),
  seasonId: randomUUID(),
  runId: randomUUID(),
  publicationId: randomUUID(),
  email: `browser-${randomUUID()}@example.invalid`,
  password: "synthetic-browser-password-123",
};

// Signed in once per project: Better Auth allows three sign-ins per 10 s, fewer than this file's tests need.
let sessionCookies: Awaited<ReturnType<BrowserContext["cookies"]>> = [];

async function assertAccessiblePage(page: Page) {
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toBeVisible();
  const overflow = await page.evaluate(() => {
    const viewportWidth = document.documentElement.clientWidth;
    return {
      fits: document.documentElement.scrollWidth <= viewportWidth,
      offenders: [...document.querySelectorAll<HTMLElement>("body *")]
        .filter((element) => element.getBoundingClientRect().right > viewportWidth + 1)
        .slice(0, 8)
        .map((element) => `${element.tagName.toLowerCase()}.${element.className}:${Math.round(element.getBoundingClientRect().right)}`),
    };
  });
  expect(overflow.fits, `Horizontal overflow from ${overflow.offenders.join(", ")}`).toBe(true);

  const unnamedControls = await page.locator("button, input, select, textarea, a[href]").evaluateAll((controls) =>
    controls.filter((control) => {
      if (control instanceof HTMLInputElement && control.type === "hidden") return false;
      const labelledBy = control.getAttribute("aria-labelledby");
      const ariaLabel = control.getAttribute("aria-label");
      const label = control instanceof HTMLElement ? control.closest("label") : null;
      return !ariaLabel && !labelledBy && !label && !(control.textContent ?? "").trim() && !control.getAttribute("title");
    }).length,
  );
  expect(unnamedControls).toBe(0);

  const structuralIssues = await page.evaluate(() => {
    const ids = [...document.querySelectorAll<HTMLElement>("[id]")].map((element) => element.id);
    const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
    const imagesWithoutAlt = [...document.querySelectorAll("img")].filter((image) => !image.hasAttribute("alt")).length;
    return { duplicateIds: [...new Set(duplicateIds)], imagesWithoutAlt, language: document.documentElement.lang };
  });
  expect(structuralIssues).toEqual({ duplicateIds: [], imagesWithoutAlt: 0, language: "en" });

  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return { visible: false, tag: "none" };
    const style = getComputedStyle(active);
    return { visible: style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0, tag: active.tagName.toLowerCase() };
  });
  expect(focus.visible, `Keyboard focus was not visible on ${focus.tag}`).toBe(true);
}

test.beforeAll(async ({ browser, baseURL }) => {
  await mkdir(process.env.PRIVATE_STORAGE_ROOT!, { recursive: true, mode: 0o700 });
  await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Browser QA Group', 'draft-browser')`, [fixture.groupId]);
  await pool.query(
    `insert into "user" (id, name, email, email_verified) values ($1, 'Browser Participant', $2, true)`,
    [fixture.userId, fixture.email],
  );
  await pool.query(
    `insert into account (id, account_id, provider_id, user_id, password, updated_at)
     values ($1, $2, 'credential', $3, $4, now())`,
    [fixture.accountId, fixture.userId, fixture.userId, await hashPassword(fixture.password)],
  );
  await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [fixture.groupId, fixture.userId]);
  await pool.query(
    `insert into role_grants (group_id, user_id, role, granted_by) values
     ($1, $2, 'participant', $2), ($1, $2, 'competition_admin', $2)`,
    [fixture.groupId, fixture.userId],
  );
  await pool.query(
    `insert into participants (id, group_id, user_id, alias, time_zone, privacy_preset)
     values ($1, $2, $3, 'Browser Participant', 'Etc/UTC', 'marker_scores')`,
    [fixture.participantId, fixture.groupId, fixture.userId],
  );
  await pool.query(
    `insert into consent_events (participant_id, actor_id, purpose, notice_version, decision)
     values ($1, $2, 'participation', 'draft-browser', 'acknowledged'),
            ($1, $2, 'health_data_processing', 'draft-browser', 'granted')`,
    [fixture.participantId, fixture.userId],
  );
  // Onboarding is complete only with both consents and a scoring profile; otherwise the app redirects to /welcome.
  await pool.query(
    `insert into scoring_profiles (participant_id, version, age_band, reference_category, verified_height_cm, effective_from, created_by)
     values ($1, 1, '30-39', 'Male', 175, '2026-01-01', $2)`,
    [fixture.participantId, fixture.userId],
  );
  await pool.query(
    `insert into participants (id, group_id, alias, time_zone, privacy_preset)
     values ($1, $2, 'Browser Peer', 'Etc/UTC', 'marker_scores')`,
    [fixture.peerParticipantId, fixture.groupId],
  );
  await pool.query(
    `insert into scoring_configs
      (id, group_id, version, state, rules, rationale, content_hash, approvals, frozen_at, effective_from)
     values ($1, $2, 'browser-v1', 'frozen', $3::jsonb, 'Browser-only synthetic fixture', $4, '[]'::jsonb, now(), now())`,
    [fixture.configId, fixture.groupId, JSON.stringify({ activeMarkers: ["vo2"], badgePolicy: { categoryMinimumEligible: 2 } }), `browser-${fixture.configId}`],
  );
  await pool.query(
    `insert into seasons
      (id, group_id, name, mode, starts_on, ends_on, baseline_starts_on, baseline_ends_on,
       state, config_id, activated_at, ended_at)
     values ($1, $2, 'Browser Season', 'simulation', '2026-01-01', '2026-03-31', '2026-01-01',
       '2026-01-14', 'ended', $3, now(), now())`,
    [fixture.seasonId, fixture.groupId, fixture.configId],
  );
  await pool.query(
    `insert into calculation_runs
      (id, season_id, input_manifest, input_hash, config_version, reference_version, engine_version,
       state, cutoff_at, idempotency_key, completed_at)
     values ($1, $2, '{}'::jsonb, $3, 'browser-v1', 'browser-reference-v1', 'browser-engine-v1',
       'completed', now(), $4, now())`,
    [fixture.runId, fixture.seasonId, `manifest-${fixture.runId}`, `browser-${fixture.runId}`],
  );
  const trace = JSON.stringify({
    markers: { vo2: { currentScore: "82", rawChange: "4", weightedHealth: "82", currentSelectedIds: [] } },
    evidence: { current: { vo2: { score: "82", eligibility: "eligible", reasons: [] } } },
    reasons: [],
  });
  await pool.query(
    `insert into score_snapshots
      (run_id, participant_id, trace, health_score, improvement_score, overall_score,
       health_rank, improvement_rank, overall_rank, eligibility)
     values ($1, $2, $3::jsonb, 82, 75, 79.2, 1, 2, 1, 'eligible'),
            ($1, $4, $3::jsonb, 78, 80, 78.8, 2, 1, 2, 'eligible')`,
    [fixture.runId, fixture.participantId, trace, fixture.peerParticipantId],
  );
  await pool.query(
    `insert into publications
      (id, season_id, run_id, sequence, state, manifest, manifest_hash, reason, published_by, published_at)
     values ($1, $2, $3, 1, 'published', '{}'::jsonb, $4, 'Browser QA publication', $5, now())`,
    [fixture.publicationId, fixture.seasonId, fixture.runId, `publication-${fixture.publicationId}`, fixture.userId],
  );
  await pool.query(`update seasons set current_publication_id = $1 where id = $2`, [fixture.publicationId, fixture.seasonId]);

  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(fixture.email);
  await page.getByLabel("Password").fill(fixture.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  sessionCookies = await context.cookies();
  await context.close();
});

test.afterAll(async () => {
  await pool.query(`delete from audit_events where actor_id = $1 or entity_id = $2`, [fixture.userId, fixture.participantId]);
  await pool.query(`delete from session where user_id = $1`, [fixture.userId]);
  await pool.query(`delete from import_rows where batch_id in (select id from import_batches where group_id = $1)`, [fixture.groupId]);
  await pool.query(`delete from import_batches where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from measurements where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from consent_events where participant_id = $1`, [fixture.participantId]);
  await pool.query(`delete from scoring_profiles where participant_id = $1`, [fixture.participantId]);
  await pool.query(`update seasons set current_publication_id = null where id = $1`, [fixture.seasonId]);
  await pool.query(`delete from publications where season_id = $1`, [fixture.seasonId]);
  await pool.query(`delete from score_snapshots where run_id = $1`, [fixture.runId]);
  await pool.query(`delete from calculation_runs where season_id = $1`, [fixture.seasonId]);
  await pool.query(`delete from seasons where id = $1`, [fixture.seasonId]);
  await pool.query(`delete from scoring_configs where id = $1`, [fixture.configId]);
  await pool.query(`delete from role_grants where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from participants where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from memberships where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from account where user_id = $1`, [fixture.userId]);
  await pool.query(`delete from groups where id = $1`, [fixture.groupId]);
  await pool.query(`delete from "user" where id = $1`, [fixture.userId]);
  await pool.end();
});

test.beforeEach(async ({ page }) => {
  await page.context().addCookies(sessionCookies);
  await page.goto("/profile/settings");
  await expect(page).toHaveURL(/\/profile\/settings$/);
});

test("authenticated participant surfaces remain readable and navigable", async ({ page }) => {
  const live = await page.request.get("/api/health/live");
  expect(live.status()).toBe(200);
  expect(await live.json()).toEqual({ status: "live" });
  const ready = await page.request.get("/api/health/ready");
  expect(ready.status()).toBe(200);
  expect(await ready.json()).toEqual({ status: "ready", checks: { database: "ready", privateStorage: "ready", deploymentGates: "ready" } });

  await assertAccessiblePage(page);
  await expect(page.getByRole("heading", { name: "Current season" })).toBeVisible();
  await expect(page.getByText("Browser Season").first()).toBeVisible();
  await expect(page.getByText("On the board", { exact: true })).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Players near you" })).toBeVisible();
  await expect(page.getByText("79.2", { exact: true }).first()).toBeVisible();
  await assertAccessiblePage(page);

  await page.goto("/leaderboard");
  await expect(page.getByRole("heading", { name: /Season standings/ })).toBeAttached();
  await expect(page.getByText("Browser Participant · You").first()).toBeVisible();
  await assertAccessiblePage(page);

  await page.goto("/admin/imports");
  await expect(page.getByRole("heading", { name: "Structured imports" })).toBeVisible();
  await page.getByLabel("Structured measurement file").setInputFiles({
    name: "browser-import.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([
      "schema_version,participant_id,source_event_id,captured_at,source_time_zone,marker,value,unit,method,device_model",
      `health-measurements-v2,${fixture.participantId},browser-provider-1,2026-02-01T08:00:00Z,Etc/UTC,vo2_max,43.2,ml/kg/min,supervised test,Browser Device`,
    ].join("\n")),
  });
  await page.getByRole("button", { name: "Validate and import" }).click();
  await expect(page.getByText("Import completed: 1 added, 0 replayed, 0 failed.")).toBeVisible();
  await expect(page.getByText("health-measurements-v2").last()).toBeVisible();
  await assertAccessiblePage(page);

  await page.goto("/admin/operations");
  await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Evidence exceptions" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Completed but unpublished" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Files and jobs" })).toBeVisible();
  await assertAccessiblePage(page);
  const exportHref = await page.getByRole("link", { name: "Download review bundle" }).getAttribute("href");
  expect(exportHref).toBeTruthy();
  const cookieHeader = (await page.context().cookies()).map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
  const exportResponse = await page.request.get(exportHref!, { headers: { cookie: cookieHeader } });
  expect(exportResponse.status()).toBe(200);
  expect(exportResponse.headers()["cache-control"]).toBe("private, no-store");
  expect(exportResponse.headers()["content-disposition"]).toContain("attachment");
  const reviewBundle = await exportResponse.json() as { manifest: { contentHash: string }; payload: { snapshots: unknown[] } };
  expect(reviewBundle.manifest.contentHash).toMatch(/^[a-f0-9]{64}$/);
  expect(reviewBundle.payload.snapshots).toHaveLength(2);
});

// Kept apart from the behaviour test so a slow run is reported as a timing failure, not a broken surface.
test("authenticated participant reads stay within the response-time budget", async ({ page }) => {
  const routes = ["/profile/settings", "/dashboard", "/leaderboard"];
  async function timedRead(route: string) {
    const started = performance.now();
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    const elapsed = performance.now() - started;
    expect(response?.status()).toBe(200);
    await expect(page.locator("h1")).toBeVisible();
    return elapsed;
  }

  // A just-started server's first requests load route modules, open database connections and fill caches;
  // those reads are not sampled.
  const warmUpRounds = 2;
  const sampledRounds = 5;
  for (let round = 0; round < warmUpRounds; round += 1) {
    for (const route of routes) await timedRead(route);
  }

  const samples: number[] = [];
  for (let round = 0; round < sampledRounds; round += 1) {
    for (const route of routes) samples.push(await timedRead(route));
  }
  const ordered = [...samples].sort((left, right) => left - right);
  const p95 = ordered[Math.ceil(ordered.length * 0.95) - 1]!;
  expect(p95, `p95 ${p95.toFixed(1)} ms from ${samples.length} authenticated reads`).toBeLessThan(2_000);
});
