// Crawls the running dev:synthetic server as a signed-out visitor and as the seeded tester,
// and writes a JSON capture (pages, redirects, CSS, assets) for build.cjs to inline.
const { createRequire } = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
const projectRequire = createRequire(path.join(__dirname, "../../package.json"));
const { chromium } = projectRequire("@playwright/test");

const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = path.join(__dirname, "capture.json");
const EMAIL = "tester@example.invalid", PASSWORD = "SyntheticTest123!";
const SEEDS = ["/", "/sign-in", "/forgot-password", "/reset-password", "/invitations/accept", "/welcome", "/dashboard",
  "/leaderboard", "/leaderboard?by=health", "/leaderboard?by=improvement", "/progress", "/history", "/measurements/new",
  "/evidence-files/new", "/disputes", "/profile/settings", "/review/evidence", "/admin/members", "/admin/seasons",
  "/admin/imports", "/admin/disputes", "/admin/data-rights", "/admin/operations"];

const keyOf = (u) => { const url = new URL(u, BASE); return url.pathname + url.search; };

async function snapshot(page) {
  return page.evaluate(() => {
    const clone = document.body.cloneNode(true);
    clone.querySelectorAll("script, nextjs-portal, next-route-announcer, [data-nextjs-toast], [data-next-badge-root]").forEach((n) => n.remove());
    const links = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
    const assets = new Set();
    document.querySelectorAll("img[src], source[srcset], img[srcset], link[rel~=icon]").forEach((el) => {
      if (el.getAttribute("src")) assets.add(el.src);
      if (el.getAttribute("href")) assets.add(el.href);
      (el.getAttribute("srcset") || "").split(",").map((s) => s.trim().split(/\s+/)[0]).filter(Boolean).forEach((s) => assets.add(new URL(s, location.href).href));
    });
    const css = [];
    for (const sheet of document.styleSheets) {
      try { css.push({ base: sheet.href || location.href, text: [...sheet.cssRules].map((r) => r.cssText).join("\n") }); } catch { /* cross-origin */ }
    }
    return { title: document.title, htmlAttrs: Object.fromEntries([...document.documentElement.attributes].map((a) => [a.name, a.value])),
      bodyAttrs: Object.fromEntries([...document.body.attributes].map((a) => [a.name, a.value])),
      body: clone.innerHTML, links, assets: [...assets], css };
  });
}

async function crawl(context, label, capture) {
  const page = await context.newPage();
  const queue = [...SEEDS], seen = new Set();
  while (queue.length) {
    const key = queue.shift();
    if (seen.has(key)) continue;
    seen.add(key);
    // A redirect landing while the dev server is still compiling can abort the first navigation.
    let res;
    for (let attempt = 1; ; attempt++) {
      try { res = await page.goto(BASE + key, { waitUntil: "networkidle", timeout: 120_000 }); break; }
      catch (e) { if (attempt >= 3) throw e; console.warn(`[${label}] retry ${key}: ${e.message.split("\n")[0]}`); await page.waitForTimeout(2000); }
    }
    await page.waitForTimeout(300);
    const finalKey = keyOf(page.url());
    if (finalKey !== key) capture.redirects[label][key] = finalKey;
    if (capture.pages[label][finalKey]) continue;
    const snap = await snapshot(page);
    capture.pages[label][finalKey] = { title: snap.title, body: snap.body, bodyAttrs: snap.bodyAttrs, status: res?.status() };
    capture.htmlAttrs = snap.htmlAttrs;
    snap.css.forEach((c) => capture.css.set(c.text, c.base));
    snap.assets.forEach((a) => capture.assetUrls.add(a));
    console.log(`[${label}] ${key}${finalKey !== key ? " -> " + finalKey : ""} (${res?.status()})`);
    for (const href of snap.links) {
      if (!href || href.startsWith("#") || /^(mailto|tel|https?:)/.test(href) && !href.startsWith(BASE)) continue;
      const k = keyOf(href);
      if (k.startsWith("/api/")) { capture.apiLinks.add(k); continue; }
      if (!seen.has(k)) queue.push(k);
    }
    // Discovered routes also get visited by the other persona, so redirects are known both ways.
    for (const href of snap.links) if (href?.startsWith("/") && !href.startsWith("/api/")) capture.allRoutes.add(keyOf(href));
  }
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const capture = { pages: { anon: {}, auth: {} }, redirects: { anon: {}, auth: {} }, css: new Map(), assetUrls: new Set(), apiLinks: new Set(), allRoutes: new Set(SEEDS), assets: {}, downloads: {}, htmlAttrs: {} };
  const viewport = { width: 1280, height: 900 };

  const auth = await browser.newContext({ viewport });
  const login = await auth.newPage();
  await login.goto(BASE + "/sign-in", { waitUntil: "networkidle", timeout: 120_000 });
  await login.fill('input[type="email"]', EMAIL);
  await login.fill('input[type="password"]', PASSWORD);
  await Promise.all([login.waitForURL((u) => !u.pathname.startsWith("/sign-in"), { timeout: 60_000 }), login.click('button[type="submit"]')]);
  console.log("signed in, landed on", login.url());
  await login.close();
  await crawl(auth, "auth", capture);
  SEEDS.splice(0, SEEDS.length, ...capture.allRoutes);
  const anon = await browser.newContext({ viewport });
  await crawl(anon, "anon", capture);

  // Inline every asset referenced by markup or CSS, fetched with the signed-in session (photos are private routes).
  const cssUrls = [];
  for (const [text, base] of capture.css) for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (!m[1].startsWith("data:")) cssUrls.push(new URL(m[1], base).href);
  for (const url of new Set([...capture.assetUrls, ...cssUrls])) {
    if (url.startsWith("data:")) continue;
    const r = await auth.request.get(url);
    if (!r.ok()) { console.warn("asset failed", r.status(), url); continue; }
    const type = (r.headers()["content-type"] || "application/octet-stream").split(";")[0];
    capture.assets[url] = `data:${type};base64,${(await r.body()).toString("base64")}`;
  }
  for (const k of capture.apiLinks) {
    const r = await auth.request.get(BASE + k);
    if (!r.ok()) { console.warn("download failed", r.status(), k); continue; }
    const type = (r.headers()["content-type"] || "application/octet-stream").split(";")[0];
    const name = /filename="?([^";]+)/.exec(r.headers()["content-disposition"] || "")?.[1] || k.split("/").pop();
    capture.downloads[k] = { name, href: `data:${type};base64,${(await r.body()).toString("base64")}` };
  }
  fs.writeFileSync(OUT, JSON.stringify({ ...capture, css: [...capture.css].map(([text, base]) => ({ text, base })), assetUrls: undefined, apiLinks: [...capture.apiLinks], allRoutes: undefined }));
  console.log(`pages: auth=${Object.keys(capture.pages.auth).length} anon=${Object.keys(capture.pages.anon).length}, css sheets=${capture.css.size}, assets=${Object.keys(capture.assets).length}, downloads=${Object.keys(capture.downloads).length}`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
