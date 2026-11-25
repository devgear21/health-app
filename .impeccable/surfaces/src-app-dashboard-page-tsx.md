---
version: 1
slug: "src-app-dashboard-page-tsx"
primary_target: "src/app/dashboard/page.tsx"
related_targets: ["src/app/globals.css","src/app/page.tsx","src/app/leaderboard/page.tsx"]
---

# Signed-in app and public entry (all routes)

Scope: every screen. Mode: Operate (the landing page at `/` is a short Persuade entry that inherits the same world).
Audience and job: invited friends on their phones, adding a reading, reading their score and rank, checking the board. The owner also runs admin and review screens.
Confirmed with the owner 2026-11-23: replace the Neka look with the owner's own prototype (`second-half-prototype (1).html`, a bundled React mock). Keep the name "Health Leaderboard"; keep resting heart rate (not blood pressure); restyle existing features only (no device connections, no theme toggle); restyle every screen, admin included. Mobile-first, shipped as a PWA.
Must stay untouched: scoring, data, routes, form behaviour, glossary wording, privacy rules.
Unresolved: PWA raster icons still carry the old lime sunrise; replacing them is asset work for the owner.

## Direction contract

THESIS: The board is about people, not dials: home puts your face between the friends just above and below you and says in one sentence how far you are from the next place. Refuses the grey stat-tile dashboard and the earlier gradient-field look.

OWN-WORLD: Warm off-white ground (#F6F6F3), white cards and pale stone cards (#ECECE8), charcoal (#2A2A2C) as the one strong surface for primary actions, the active tab and the headline tile. One periwinkle brand blue (#5B7CF0) for focus, verified ticks and the "next play" pill, used as a soft blurred glow behind faces. DM Sans throughout, semibold tight headings, tabular numerals. Round everything: 20–28px cards, full pills for buttons, chips and segmented controls. Each marker has a small soft 3D illustration in its own tone.

STORY: The participant sees who is just ahead and behind, which marker to work on next, and reaches Log in one tap from a floating pill tab bar.

FIRST VIEWPORT: Phone. Brand tile and name top-left, own avatar top-right. Centred lead line (season, days left) above a large heading ("2.3 points behind Jess"). Below, the viewer's avatar large in the centre on a blurred blue glow, neighbours half off-screen either side, score in a frosted pill overlapping the avatar's bottom edge, then rank and movement chip. Two tiles: Current health (charcoal) and Improving (stone), each with an arrow disc. Floating white pill tab bar at the bottom; the active tab is a charcoal pill with its label.

Signature move: neighbours flanking your face with the gap to the next place as the page title. Motion grammar: the active tab pill and press-scale on tiles; nothing animates on load beyond a slow bob of the hero glow, off under reduced motion.

FORM: seed: none (pinned) — "now update the UI to second-half-prototype (1).html … the app is a mobile first application and will be converted through PWA"

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
