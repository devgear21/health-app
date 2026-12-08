import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";

import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

import { seedOnboardedParticipant } from "../helpers/onboarded-participant";

const databaseUrl = process.env.MIGRATION_DATABASE_URL;
if (!databaseUrl) throw new Error("MIGRATION_DATABASE_URL is required for browser tests");

const pool = new pg.Pool({ connectionString: databaseUrl });
const password = "synthetic-browser-password-123";

/** A competition member. `signsIn` members get a password and an onboarded participant; the others only fill the roster. */
function member(alias: string, signsIn: boolean) {
  return { alias, signsIn, userId: randomUUID(), participantId: randomUUID(), accountId: randomUUID(), email: `roster-${randomUUID()}@example.invalid` };
}

const admin = member("Ada Admin", true);
const player = member("Ben Player", true);
const cara = member("Cara Extra", false);
const dan = member("Dan Extra", false);
const members = [admin, player, cara, dan];
const fixture = { groupId: randomUUID(), configId: randomUUID(), seasonId: randomUUID(), pastSeasonId: randomUUID() };

type Cookies = Awaited<ReturnType<BrowserContext["cookies"]>>;
const sessions = new Map<string, Cookies>();
const cleanups: Array<() => Promise<void>> = [];

// Kept in step with tests/e2e/participant-surfaces.spec.ts.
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

/**
 * Signs in once and keeps the cookies. Better Auth allows three sign-ins per 10 s, and the other spec file signs in
 * too, so a refused attempt waits out the window and tries again.
 */
async function signIn(browser: Browser, baseURL: string | undefined, person: typeof admin): Promise<Cookies> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const context = await browser.newContext({ baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/sign-in");
      await page.getByLabel("Email").fill(person.email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      const signedIn = await page.waitForURL(/\/dashboard$/, { timeout: 10_000 }).then(() => true, () => false);
      if (signedIn) return await context.cookies();
    } finally {
      await context.close();
    }
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new Error(`Could not sign in as ${person.alias}`);
}

async function actAs(page: Page, person: typeof admin) {
  await page.context().clearCookies();
  await page.context().addCookies(sessions.get(person.userId)!);
}

/** The page as freshly loaded, so the keyboard check starts from the top rather than wherever the last click left focus. */
async function assertAccessibleAfterReload(page: Page) {
  await page.reload();
  await assertAccessiblePage(page);
}

/** The aliases of the listed rows, top to bottom. */
async function listedAliases(page: Page) {
  return page.locator(".participants-list .board-person strong").allInnerTexts();
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  await mkdir(process.env.PRIVATE_STORAGE_ROOT!, { recursive: true, mode: 0o700 });
  await pool.query(`insert into groups (id, name, policy_version) values ($1, 'Roster QA Group', 'draft-browser')`, [fixture.groupId]);
  for (const person of members) {
    await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, $2, $3, true)`, [person.userId, person.alias, person.email]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [fixture.groupId, person.userId]);
    await pool.query(`insert into role_grants (group_id, user_id, role, granted_by) values ($1, $2, 'participant', $3)`, [fixture.groupId, person.userId, admin.userId]);
    if (person.signsIn) {
      await pool.query(
        `insert into account (id, account_id, provider_id, user_id, password, updated_at) values ($1, $2, 'credential', $3, $4, now())`,
        [person.accountId, person.userId, person.userId, await hashPassword(password)],
      );
      const seeded = await seedOnboardedParticipant(pool, { groupId: fixture.groupId, userId: person.userId, participantId: person.participantId, alias: person.alias, noticeVersion: "draft-browser" });
      cleanups.push(seeded.cleanup);
    } else {
      await pool.query(
        `insert into participants (id, group_id, user_id, alias, time_zone, privacy_preset) values ($1, $2, $3, $4, 'Etc/UTC', 'marker_scores')`,
        [person.participantId, fixture.groupId, person.userId, person.alias],
      );
    }
  }
  await pool.query(`insert into role_grants (group_id, user_id, role, granted_by) values ($1, $2, 'competition_admin', $2)`, [fixture.groupId, admin.userId]);
  await pool.query(
    `insert into scoring_configs
      (id, group_id, version, state, rules, rationale, content_hash, approvals, frozen_at, effective_from)
     values ($1, $2, 'roster-v1', 'frozen', $3::jsonb, 'Browser-only synthetic fixture', $4, '[]'::jsonb, now(), now())`,
    [fixture.configId, fixture.groupId, JSON.stringify({ activeMarkers: ["vo2"], badgePolicy: { categoryMinimumEligible: 2 } }), `roster-${fixture.configId}`],
  );
  // A running season (the current one, with an empty roster) and an ended one for the season picker.
  await pool.query(
    `insert into seasons
      (id, group_id, name, mode, starts_on, ends_on, baseline_starts_on, baseline_ends_on, state, config_id, activated_at, ended_at)
     values ($1, $3, 'Roster Season', 'simulation', '2026-11-01', '2027-01-31', '2026-11-01', '2026-11-14', 'active', $4, now(), null),
            ($2, $3, 'Past Season', 'simulation', '2026-01-01', '2026-03-31', '2026-01-01', '2026-01-14', 'ended', $4, now(), now())`,
    [fixture.seasonId, fixture.pastSeasonId, fixture.groupId, fixture.configId],
  );

  for (const person of [admin, player]) sessions.set(person.userId, await signIn(browser, baseURL, person));
});

test.afterAll(async () => {
  const userIds = members.map((person) => person.userId);
  await pool.query(`delete from audit_events where actor_id = any($1::uuid[])`, [userIds]);
  await pool.query(`delete from session where user_id = any($1::uuid[])`, [userIds]);
  await pool.query(`delete from friendships where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from friend_requests where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from roster_places where season_id = any($1::uuid[])`, [[fixture.seasonId, fixture.pastSeasonId]]);
  await pool.query(`delete from seasons where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from scoring_configs where id = $1`, [fixture.configId]);
  await pool.query(`delete from role_grants where group_id = $1`, [fixture.groupId]);
  for (const cleanup of cleanups) await cleanup();
  await pool.query(`delete from participants where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from memberships where group_id = $1`, [fixture.groupId]);
  await pool.query(`delete from account where user_id = any($1::uuid[])`, [userIds]);
  await pool.query(`delete from groups where id = $1`, [fixture.groupId]);
  await pool.query(`delete from "user" where id = any($1::uuid[])`, [userIds]);
  await pool.end();
});

test("an admin adds selected members and everyone to a season's roster, and removes someone", async ({ page }) => {
  await actAs(page, admin);
  await page.goto("/admin/seasons");
  const season = page.locator("article.season-card").filter({ has: page.getByRole("heading", { name: "Roster Season", level: 2 }) });
  const roster = season.locator(".roster-list > li");
  await expect(season.getByText("Nobody is on the roster yet.")).toBeVisible();
  await assertAccessiblePage(page);

  const candidates = season.getByRole("group", { name: "Members not on the roster" });
  await expect(candidates.getByRole("button", { name: "Add selected" })).toBeDisabled();
  await candidates.getByLabel("Ben Player").check();
  await candidates.getByLabel("Cara Extra").check();
  await candidates.getByRole("button", { name: "Add selected" }).click();
  await expect(roster).toHaveCount(2);
  await expect(roster.filter({ hasText: "Ben Player" })).toContainText("Awaiting reply");
  await expect(roster.filter({ hasText: "Cara Extra" })).toContainText("Awaiting reply");
  await expect(candidates.getByLabel("Ben Player")).toHaveCount(0);

  await candidates.getByRole("button", { name: "Add everyone" }).click();
  await expect(roster).toHaveCount(4);
  await expect(season.getByText("Every member is on the roster.")).toBeVisible();
  await expect(season.getByRole("heading", { name: /Roster/, level: 3 })).toContainText("0 competing of 4");

  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe("Remove Dan Extra from this season's roster?");
    void dialog.accept();
  });
  await roster.filter({ hasText: "Dan Extra" }).getByRole("button", { name: "Remove" }).click();
  await expect(roster).toHaveCount(3);
  await expect(season.getByRole("group", { name: "Members not on the roster" }).getByLabel("Dan Extra")).toBeVisible();

  // An ended season's roster is final: no adding or removing.
  const past = page.locator("article.season-card").filter({ has: page.getByRole("heading", { name: "Past Season", level: 2 }) });
  await expect(past.getByText("Nobody is on the roster yet.")).toBeVisible();
  await expect(past.getByRole("button", { name: "Add everyone" })).toHaveCount(0);
  await assertAccessibleAfterReload(page);
});

test("an awaited participant accepts from the dashboard notice; another declines and is told they are not competing", async ({ page }) => {
  await actAs(page, admin);
  await page.goto("/dashboard");
  const notices = page.getByRole("region", { name: "Waiting on your answer" });
  const invitation = notices.locator(".reply-notice").filter({ hasText: "You've been added to Roster Season (1 Nov to 31 Jan). Do you want to compete?" });
  await expect(invitation).toContainText("Simulation:");
  await expect(page.getByRole("heading", { name: "You're not competing in Roster Season" })).toBeVisible();
  await assertAccessiblePage(page);
  await invitation.getByRole("button", { name: "Accept" }).click();
  await expect(notices).toHaveCount(0);
  // Competing, with the baseline window over and nothing published yet.
  await expect(page.getByRole("heading", { name: "No score yet", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /not competing/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "Waiting on your answer" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "See everyone in this season" })).toHaveAttribute("href", `/seasons/${fixture.seasonId}/participants`);

  await actAs(page, player);
  await page.goto("/dashboard");
  await notices.locator(".reply-notice").filter({ hasText: "Roster Season" }).getByRole("button", { name: "Decline" }).click();
  await expect(notices).toHaveCount(0);
  const notCompeting = page.locator("section").filter({ has: page.getByRole("heading", { name: "You're not competing in Roster Season" }) });
  await expect(notCompeting).toBeVisible();
  // Declined can still accept until the season ends.
  await expect(notCompeting.getByRole("button", { name: "Accept" })).toBeVisible();
  await expect(notCompeting.getByRole("link", { name: "Log a reading" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "You're not competing in Roster Season" })).toBeVisible();
  await assertAccessiblePage(page);
});

test("the Season Participants view orders rows by state and carries the viewer's own Accept and Leave season", async ({ page }) => {
  await actAs(page, player);
  await page.goto("/seasons/current/participants");
  await expect(page).toHaveURL(new RegExp(`/seasons/${fixture.seasonId}/participants$`));
  await expect(page.getByRole("heading", { name: "Everyone in Roster Season", level: 1 })).toBeVisible();
  expect(await listedAliases(page)).toEqual(["Ada Admin", "Cara Extra", "Ben Player · You"]);
  const ownRow = page.locator(".participants-row.is-viewer");
  await expect(ownRow).toContainText("Declined");
  await assertAccessiblePage(page);

  await ownRow.getByRole("button", { name: "Accept" }).click();
  await expect(ownRow).toContainText("Competing");
  await expect.poll(() => listedAliases(page)).toEqual(["Ada Admin", "Ben Player · You", "Cara Extra"]);

  await ownRow.getByRole("button", { name: "Leave season" }).click();
  const confirm = ownRow.getByRole("group", { name: "Leave this season?" });
  await confirm.getByRole("button", { name: "Stay" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(ownRow).toContainText("Competing");
  await ownRow.getByRole("button", { name: "Leave season" }).click();
  await ownRow.getByRole("group", { name: "Leave this season?" }).getByRole("button", { name: "Leave" }).click();
  await expect(ownRow).toContainText("Left");
  await expect.poll(() => listedAliases(page)).toEqual(["Ada Admin", "Cara Extra", "Ben Player · You"]);
  // Someone who left can only come back through an admin, so their row offers nothing.
  await expect(ownRow.getByRole("button")).toHaveCount(0);

  const picker = page.getByLabel("Season");
  await expect(picker.locator("option")).toHaveText(["Roster Season (simulation)", "Past Season (simulation)"]);
  await picker.selectOption({ label: "Past Season (simulation)" });
  await expect(page).toHaveURL(new RegExp(`/seasons/${fixture.pastSeasonId}/participants$`));
  await expect(page.getByRole("heading", { name: "Everyone in Past Season", level: 1 })).toBeVisible();
  await expect(page.getByText("No one is on this season's roster yet.")).toBeVisible();
  await assertAccessibleAfterReload(page);
});

test("friend requests are sent, cancelled, accepted from the dashboard and undone by unfriending", async ({ page }) => {
  await actAs(page, player);
  await page.goto(`/seasons/${fixture.seasonId}/participants`);
  const adaRow = page.locator(".participants-row").filter({ hasText: "Ada Admin" });
  await adaRow.getByRole("button", { name: "Add friend" }).click();
  await expect(adaRow.getByRole("group", { name: "Friend request to Ada Admin" })).toContainText("Requested");

  await page.goto(`/participants/${cara.participantId}`);
  await page.getByRole("button", { name: "Add friend" }).click();
  await expect(page.getByRole("group", { name: "Friend request to Cara Extra" })).toContainText("Requested");
  await assertAccessibleAfterReload(page);

  await page.goto("/friends?tab=requests");
  await expect(page.getByRole("heading", { name: "Friends", level: 1 })).toBeVisible();
  const sent = page.getByRole("list", { name: "Friend requests you sent" });
  await expect(sent.locator("li")).toHaveCount(2);
  await assertAccessiblePage(page);
  await sent.getByRole("group", { name: "Friend request to Cara Extra" }).getByRole("button", { name: "Cancel" }).click();
  await expect(sent.locator("li")).toHaveCount(1);
  await expect(sent).toContainText("Ada Admin");
  await expect(page.getByText("No one is waiting on your answer.")).toBeVisible();

  await actAs(page, admin);
  await page.goto("/dashboard");
  const badgeLink = page.getByRole("link", { name: "Friends, 1 friend request" });
  await expect(badgeLink).toHaveText("1");
  const request = page.getByRole("region", { name: "Waiting on your answer" }).locator(".reply-notice").filter({ hasText: "Ben Player sent you a friend request." });
  await request.getByRole("button", { name: "Accept" }).click();
  await expect(request).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Friends", exact: true })).toBeVisible();
  await expect(page.locator(".friends-count")).toHaveCount(0);

  await page.getByRole("link", { name: "Friends", exact: true }).click();
  await expect(page).toHaveURL(/\/friends$/);
  const friends = page.getByRole("list", { name: "Your friends" });
  const benRow = friends.locator("li").filter({ hasText: "Ben Player" });
  await expect(benRow).toContainText("Friends since");
  await expect(benRow.getByRole("link", { name: "Ben Player" })).toHaveAttribute("href", `/participants/${player.participantId}`);
  await assertAccessibleAfterReload(page);

  await benRow.getByRole("button", { name: "Unfriend" }).click();
  await benRow.getByRole("group", { name: "Unfriend Ben Player?" }).getByRole("button", { name: "Unfriend" }).click();
  await expect(page.getByText("No friends yet.")).toBeVisible();

  // The friendship is gone for both: Ben's row offers Add friend again.
  await page.goto(`/seasons/${fixture.seasonId}/participants`);
  await expect(page.locator(".participants-row").filter({ hasText: "Ben Player" }).getByRole("button", { name: "Add friend" })).toBeVisible();
});
