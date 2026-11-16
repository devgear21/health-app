---
version: 1
slug: "src-app-dashboard-page-tsx"
primary_target: "src/app/dashboard/page.tsx"
related_targets: ["src/app/globals.css","src/app/page.tsx","src/app/leaderboard/page.tsx"]
---

# Signed-in app and public entry (all routes)

Scope: every screen. Mode: Operate (the landing page at `/` is a short Persuade entry that inherits the same world).
Audience and job: invited friends on their phones, adding a reading, reading their score and rank, checking the board. The owner also runs admin and review screens.
Confirmed with the owner 2026-11-15: restyle everything; hero is a drawn figure, not a photo; phone-first.
Must stay untouched: scoring, data, routes, form behaviour, glossary wording, privacy rules.
Unresolved: none.

## Direction contract

THESIS: Your body's readings are the scoreboard: the home screen pins your score to a figure and lays each marker out as its own coloured field. Refuses the category default of a grey stat-tile dashboard with one accent.

OWN-WORLD: Near-white ground with a faint dot grid. Fields of grainy gradient (sage green, amber, clay-to-slate, olive, taupe) each lit by one soft bloom, carrying white type and hairline white line-art. One lime-yellow accent for "now", the active tab and the primary action. Ink is a warm olive-black. Light geometric sans (Urbanist): large light numerals, lowercase medium labels, small boxed status chips. Frosted tiles only for the arrow and time chips that sit on a gradient. Radius about 28px on fields.

STORY: The participant sees where they stand, which marker to work on next, and reaches "add a reading" in one tap.

FIRST VIEWPORT: Phone. Brand tile and name top-left, own avatar top-right. Centre: blurred drawn head-and-shoulders figure on the dot grid. Left callout pinned to the shoulder: current health, with improvement as its chip. Right callout pinned to the chest: your score at the largest size, rank and movement as its chip. Below, a sage season strip with tick dates and a lime "Now" tag. Then the six marker fields in two columns. Floating bottom tab bar; the add-a-reading tab is the lime tile.

Signature move: readings pinned to the figure by glowing lime pins with hairline leaders. Motion grammar: pins pulse once on load, the season strip's Now tag slides to its date; nothing else animates beyond hover and press.

FORM: seed: none (pinned) — "Create a pixel perfect UI like Neka UI", with the hero figure confirmed as "Drawn figure".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
