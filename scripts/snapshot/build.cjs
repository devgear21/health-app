// Turns capture.json into one self-contained HTML file: inlined CSS, fonts, downloads and every captured page,
// with a small hash router that replays the server's routing, sign-in and sign-out offline.
const fs = require("node:fs");
const path = require("node:path");

const capture = JSON.parse(fs.readFileSync(path.join(__dirname, "capture.json"), "utf8"));
const OUT = process.argv[2] ?? path.join(__dirname, "health-leaderboard-synthetic.html");
const ORIGIN = "http://localhost:3000";

const inlineUrl = (raw, base) => {
  if (raw.startsWith("data:") || raw.startsWith("#")) return null;
  return capture.assets[new URL(raw, base).href] ?? null;
};
const rewriteCss = (text, base) => text.replace(/url\(\s*(?:(["'])(.*?)\1|([^"')\s]+))\s*\)/g, (whole, _q, quoted, bare) => {
  const data = inlineUrl(quoted ?? bare, base);
  return data ? `url("${data}")` : whole;
});

const css = capture.css
  .filter((sheet) => !sheet.text.includes("__nextjs")) // the dev overlay's own fonts
  .map((sheet) => rewriteCss(sheet.text, sheet.base)).join("\n");

const rewriteBody = (html) => html
  .replace(/(\s(?:src|href)=")([^"]+)"/g, (whole, attr, url) => {
    const data = /^(\/_next\/|\/api\/participants\/|\/api\/profile\/photo|http)/.test(url) ? inlineUrl(url.replace(/&amp;/g, "&"), ORIGIN) : null;
    return data ? `${attr}${data}"` : whole;
  })
  .replace(/<div hidden=""><!--\$--><!--\/\$--><\/div>/g, "");

const pages = {};
for (const label of ["anon", "auth"]) {
  pages[label] = {};
  for (const [key, page] of Object.entries(capture.pages[label])) pages[label][key] = { ...page, body: rewriteBody(page.body) };
}

const data = { pages, redirects: capture.redirects, downloads: capture.downloads, htmlAttrs: capture.htmlAttrs,
  credentials: { email: "tester@example.invalid", password: "SyntheticTest123!" }, capturedAt: new Date().toISOString() };

const runtime = String.raw`
(() => {
  const D = JSON.parse(document.getElementById("snapshot-data").textContent);
  const SESSION = "health-leaderboard-snapshot-signed-in";
  const signedIn = () => sessionStorage.getItem(SESSION) === "1";
  const setSignedIn = (v) => v ? sessionStorage.setItem(SESSION, "1") : sessionStorage.removeItem(SESSION);
  const toastEl = document.createElement("div");
  toastEl.className = "snapshot-toast"; toastEl.setAttribute("role", "status");
  let toastTimer;
  const toast = (text) => { toastEl.textContent = text; toastEl.dataset.show = "1"; clearTimeout(toastTimer); toastTimer = setTimeout(() => delete toastEl.dataset.show, 3800); };
  const NOT_SAVED = "Offline snapshot: this action needs the live server, so nothing was saved.";

  const currentKey = () => { const h = decodeURIComponent(location.hash.slice(1)); return h.startsWith("/") ? h : "/"; };
  const go = (key) => { if (currentKey() === key) render(); else location.hash = key; };

  function resolve(key) {
    const label = signedIn() ? "auth" : "anon";
    for (let i = 0; i < 5 && D.redirects[label][key]; i++) key = D.redirects[label][key];
    const page = D.pages[label][key] ?? D.pages.anon[key] ?? D.pages.auth[key];
    // Signed-out visitors get bounced to sign-in for any protected page, as the server does.
    if (!page && !signedIn()) return { key: "/sign-in", page: D.pages.anon["/sign-in"] };
    return { key, page };
  }

  function render() {
    const requested = currentKey();
    const { key, page } = resolve(requested);
    if (key !== requested) history.replaceState(null, "", "#" + key);
    document.title = page ? page.title : "Not found · Health Leaderboard";
    document.body.innerHTML = page ? page.body
      : '<main class="home-shell"><h1>Page not captured</h1><p>This route wasn\u2019t part of the snapshot.</p><p><a class="button primary" href="/">Go home</a></p></main>';
    for (const [k, v] of Object.entries(page?.bodyAttrs ?? {})) document.body.setAttribute(k, v);
    clearTimeout(toastTimer); delete toastEl.dataset.show;
    document.body.appendChild(toastEl);
    window.scrollTo(0, 0);
  }

  function download(key) {
    const file = D.downloads[key];
    if (!file) return toast("Offline snapshot: this file wasn\u2019t captured.");
    const a = document.createElement("a");
    a.href = file.href; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const link = event.target.closest("a[href]");
    if (link) {
      const href = link.getAttribute("href");
      if (href.startsWith("#")) { event.preventDefault(); document.getElementById(href.slice(1))?.scrollIntoView({ behavior: "smooth" }); return; }
      if (href.startsWith("/api/")) { event.preventDefault(); download(href); return; }
      if (href.startsWith("/")) { event.preventDefault(); go(href); return; }
      return; // external links behave normally
    }
    const button = event.target.closest("button");
    if (button && !button.disabled && !(button.form && button.type === "submit")) {
      if (/^\s*sign out\s*$/i.test(button.textContent)) { setSignedIn(false); go("/sign-in"); return; }
      if (button.type !== "reset" && !button.closest("details > summary")) { event.preventDefault(); toast(NOT_SAVED); }
    }
  }, true);

  document.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    const email = form.querySelector('input[type="email"]'), password = form.querySelector('input[type="password"][name="password"]');
    if (currentKey() === "/sign-in" && email && password) {
      const message = form.querySelector(".form-message");
      if (email.value.trim().toLowerCase() === D.credentials.email && password.value === D.credentials.password) { setSignedIn(true); go("/dashboard"); }
      else if (message) message.textContent = "We couldn\u2019t sign you in with those details.";
      return;
    }
    toast(NOT_SAVED);
  }, true);

  window.addEventListener("hashchange", render);
  render();
})();
`;

const attrs = Object.entries(data.htmlAttrs).map(([k, v]) => ` ${k}="${v.replace(/"/g, "&quot;")}"`).join("");
const html = `<!doctype html>
<html${attrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f5f5f5">
<meta name="description" content="Private research-informed competition scoring — offline synthetic snapshot">
<title>Health Leaderboard</title>
<style>${css}</style>
<style>
.snapshot-toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,16px);max-width:min(92vw,460px);padding:12px 18px;border-radius:14px;background:#1f2016;color:#fff;font:500 14px/1.4 var(--font-sans,system-ui),system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.2);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;z-index:2147483647}
.snapshot-toast[data-show]{opacity:1;transform:translate(-50%,0)}
</style>
</head>
<body>
<script type="application/json" id="snapshot-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script>${runtime}</script>
</body>
</html>
`;
fs.writeFileSync(OUT, html);
console.log(`wrote ${OUT} (${(html.length / 1024 / 1024).toFixed(2)} MB)`);
