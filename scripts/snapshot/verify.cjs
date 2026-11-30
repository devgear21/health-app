// Opens the bundle from file:// with all network blocked and walks the main flows.
const { createRequire } = require("node:module");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = createRequire(path.join(__dirname, "../../package.json"))("@playwright/test");

const FILE = pathToFileURL(process.argv[2] ?? path.join(__dirname, "health-leaderboard-synthetic.html")).href;
const shots = path.join(__dirname, "shots");
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) process.exitCode = 1; };

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const requests = [];
  await context.route("**/*", (route) => { const u = route.request().url(); if (u.startsWith("file:") || u.startsWith("data:")) return route.continue(); requests.push(u); return route.abort(); });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(FILE);
  check(await page.locator("h1").first().textContent().then((t) => t.includes("Progress you can measure")), "landing page renders");
  check(await page.evaluate(() => document.fonts.check("16px Urbanist") || [...document.fonts].some((f) => f.status === "loaded")), "inlined font loads");
  await page.screenshot({ path: path.join(shots, "1-landing.png") });

  await page.goto(FILE + "#/leaderboard");
  await page.waitForFunction(() => location.hash === "#/sign-in", null, { timeout: 3000 }).catch(() => {});
  check(page.url().endsWith("#/sign-in"), "protected page redirects to sign-in when signed out");

  await page.fill('input[type="email"]', "tester@example.invalid");
  await page.fill('input[type="password"]', "wrong-password-123");
  await page.click('button[type="submit"]');
  check((await page.locator(".form-message").textContent()).includes("couldn"), "wrong password shows the real error");

  await page.fill('input[type="password"]', "SyntheticTest123!");
  await page.click('button[type="submit"]');
  check(page.url().endsWith("#/dashboard"), "correct credentials land on dashboard");
  await page.screenshot({ path: path.join(shots, "2-dashboard.png"), fullPage: true });

  await page.click('nav.tabs a[href="/leaderboard"]');
  check(page.url().endsWith("#/leaderboard"), "tab navigation works");
  const rows = await page.locator("a[href^=\"/participants/\"]").count();
  check(rows > 10, `leaderboard shows rows (${rows})`);
  await page.screenshot({ path: path.join(shots, "3-leaderboard.png"), fullPage: true });

  const sortLink = page.locator('a[href="/leaderboard?by=health"]').first();
  if (await sortLink.count()) { await sortLink.click(); check(page.url().includes("by=health"), "leaderboard sort link works"); }

  const participant = page.locator('a[href^="/participants/"]').first();
  await participant.click();
  check(page.url().includes("#/participants/"), "participant detail opens");
  await page.screenshot({ path: path.join(shots, "4-participant.png"), fullPage: true });

  await page.goto(FILE + "#/measurements/new?marker=waist_circumference");
  const form = page.locator("form").first();
  await form.evaluate((f) => f.requestSubmit ? f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })) : null);
  check((await page.locator(".snapshot-toast").textContent()).includes("nothing was saved"), "form submit shows not-saved notice");
  await page.screenshot({ path: path.join(shots, "5-measurement.png"), fullPage: true });

  await page.goto(FILE + "#/profile/settings");
  const exportLink = page.locator('a[href="/api/profile/export"]');
  if (await exportLink.count()) {
    const [dl] = await Promise.all([page.waitForEvent("download"), exportLink.click()]);
    check(dl.suggestedFilename() === "health-leaderboard-export.json", "data export downloads from inlined copy");
  }
  for (const route of ["/admin/members", "/admin/seasons", "/review/evidence", "/progress", "/history"]) {
    await page.goto(FILE + "#" + route);
    check(page.url().endsWith(route) && (await page.locator("main, h1").count()) > 0, `${route} renders`);
  }
  await page.screenshot({ path: path.join(shots, "6-history.png"), fullPage: true });

  await page.goto(FILE + "#/profile/settings");
  await page.locator("button", { hasText: /^Sign out$/ }).first().click();
  check(page.url().endsWith("#/sign-in"), "sign out returns to sign-in");
  await page.goto(FILE + "#/dashboard");
  await page.waitForFunction(() => location.hash === "#/sign-in", null, { timeout: 3000 }).catch(() => {});
  check(page.url().endsWith("#/sign-in"), "dashboard is protected again after sign out");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(FILE + "#/"); await page.screenshot({ path: path.join(shots, "7-mobile-landing.png"), fullPage: true });

  check(requests.length === 0, `no network requests (${requests.length}${requests.length ? ": " + requests.slice(0, 3).join(", ") : ""})`);
  check(errors.length === 0, `no page errors ${errors.join("; ")}`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
