---
name: Health Leaderboard
description: A private health league for friends, drawn as faces on a soft glow over warm white, stone and charcoal cards.
colors:
  ground: "#f6f6f3"
  surface: "#ffffff"
  sunken: "#ecece8"
  ink: "#1d1d1f"
  charcoal: "#2a2a2c"
  muted: "#626268"
  line: "#e3e3de"
  line-strong: "#cfcfc8"
  brand: "#5b7cf0"
  brand-ink: "#3552c4"
  brand-soft: "#e7ecfd"
  good: "#1f8a57"
  good-soft: "#e1f2e8"
  bad: "#c43d3d"
  bad-soft: "#f9e3e1"
  warn-ink: "#8a5a12"
  warn-soft: "#fbefd6"
  marker-sun: "#f5a23d"
  marker-lilac: "#9a6bf0"
  marker-aqua: "#22afc0"
  marker-coral: "#f2766b"
  marker-mint: "#2fb37a"
  marker-blue: "#5b7cf0"
typography:
  display:
    fontFamily: "DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 10.5vw, 2.875rem)"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.875rem, 8vw, 2.375rem)"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  title:
    fontFamily: "DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  numeral:
    fontFamily: "DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  lead:
    fontFamily: "DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  body:
    fontFamily: "DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.005em"
  label:
    fontFamily: "DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.3
rounded:
  control: "1rem"
  tile: "1.25rem"
  card: "1.5rem"
  pill: "999px"
spacing:
  hairline: "0.25rem"
  tight: "0.6rem"
  gap: "0.75rem"
  tile: "1rem"
  gutter: "1.25rem"
  block: "1.5rem"
  section: "2.5rem"
components:
  button-primary:
    backgroundColor: "{colors.charcoal}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 1.25rem"
    height: "2.75rem"
  button-primary-hover:
    backgroundColor: "#3a3a3d"
  button-primary-large:
    backgroundColor: "{colors.charcoal}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    height: "3.5rem"
    width: "100%"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 1.25rem"
    height: "2.75rem"
  button-outline-hover:
    backgroundColor: "{colors.sunken}"
  button-ghost:
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 1.25rem"
  tab-bar:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    padding: "0.4rem"
  tab-active:
    backgroundColor: "{colors.charcoal}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    height: "3.25rem"
  chip-good:
    backgroundColor: "{colors.good-soft}"
    textColor: "{colors.good}"
    rounded: "{rounded.pill}"
    typography: "{typography.label}"
    padding: "0.2rem 0.65rem"
  chip-bad:
    backgroundColor: "{colors.bad-soft}"
    textColor: "{colors.bad}"
    rounded: "{rounded.pill}"
    typography: "{typography.label}"
    padding: "0.2rem 0.65rem"
  chip-plain:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    typography: "{typography.label}"
    padding: "0.2rem 0.65rem"
  chip-brand:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    typography: "{typography.label}"
    padding: "0.2rem 0.65rem"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "1.25rem"
  list-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "0.9rem 1.25rem"
  tile-stone:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    padding: "1rem"
  tile-charcoal:
    backgroundColor: "{colors.charcoal}"
    textColor: "{colors.surface}"
    rounded: "{rounded.tile}"
    padding: "1rem"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.7rem 1rem"
    height: "3.25rem"
  segmented:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    padding: "0.3rem"
  segmented-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "2.75rem"
---

# Design System: Health Leaderboard

## Overview

**Creative North Star: "Faces on a Glow"**

The board is about people, not dials. Home puts your own face, large, in the middle of a soft blurred periwinkle glow, with the friends just above and below you half off the screen on either side, and the page title is one sentence about the gap to the next place. Everything else in the app is the quiet frame around that: a warm off-white ground, white cards and pale stone tiles, and charcoal as the one strong surface, used for the primary action, the active tab and the headline tile. (The North Star name is the documenter's summary of the build and has not been confirmed by the owner.)

The world is soft and round. Cards are 20 to 24px rounded rectangles with a barely-there ambient shadow; buttons, chips, segmented controls and the tab bar are full pills. Colour arrives in three places only: the periwinkle brand (focus, verified ticks, the "Next play" chip, the glow), the status pairs (green, red, amber on their soft tints), and the six marker tones, each of which owns one small soft 3D illustration, one chart line and one header glow. DM Sans carries everything: semibold, tightly tracked headings and tabular numerals; nothing is uppercase.

It is a phone-first PWA. Participant screens are a single column no wider than 30rem with a fixed floating pill tab bar at the bottom; admin screens widen to 64rem and use multi-column grids. Density is generous on home and standings, compact on working screens (forms, lists, definition grids). Motion is limited to the active tab pill growing, press-scale on tappable tiles, and a slow drift of the hero glow, all off under reduced motion. The world replaced the earlier lime/olive gradient-field look entirely.

**Key Characteristics:**
- Warm off-white ground, white cards, pale stone tiles, one charcoal strong surface.
- One periwinkle brand blue, used sparingly and as a blurred grain-textured glow behind faces and illustrations.
- Six marker tones, each tied to one soft lit illustration, chart line and glow.
- DM Sans throughout, semibold and tightly tracked, tabular numerals everywhere a number is read.
- Full pills for every control; 16 / 20 / 24px radii for fields, tiles and cards.
- A floating white pill tab bar whose active tab becomes a charcoal pill with its label.

## Colors

A neutral, warm-white world with one cool accent and a small set of per-marker tones.

### Primary
- **Periwinkle** (brand): focus rings and field focus, verified ticks and icons inside cards, the "Next play" chip, the award disc, timeline dots, the viewer's ring on the podium and the viewer's row outline, and the blurred glow behind faces. It is an accent, never a large fill.
- **Deep Periwinkle** (brand-ink): text on periwinkle tint (verified tags, count badges, text buttons, expiry notices, links inside notes).
- **Periwinkle Mist** (brand-soft): tint behind brand-ink text, the improve-next note, expiry warnings, selection, and the 4px focus halo on fields.

### Secondary
- **Marker tones**: sun (VO2 max), lilac (waist-to-height), aqua (HbA1c), coral (resting heart rate), mint (body fat), blue (sleep, body weight). Each tone is a four-stop set in `src/ui/marker-art.tsx` (tint, a, b, ink); the frontmatter records the `a` stop, which is also the chart line colour and the progress-header glow. A marker keeps its tone everywhere it appears.
- **Season gradient** (`#ff9a62` to `#ff5fa8` to `#8c7bff` to periwinkle): only the season progress bar fill. The brand mark uses a sibling pink-violet-sky gradient (`#ff5fa8`, `#8c7bff`, `#3fb8f0`). Initials avatars draw from an eight-pair gradient list keyed by participant id.

### Tertiary
- **Status pairs**: good on good-soft (improved, eligible, rank up), bad on bad-soft (rank down, rejected, errors, destructive text), warn-ink on warn-soft (provisional, pending, mismatches). Text always sits on its own soft tint.

### Neutral
- **Warm Paper** (ground): page background, theme colour and PWA background colour.
- **White Card** (surface): cards, list cards, the tab bar, inputs, the active segment.
- **Pale Stone** (sunken): tiles (score, marker, badge, award, board rows), checklist rows, segmented and range tracks, hover on white controls.
- **Charcoal** (charcoal): primary buttons, the active tab, the headline tile in each tile pair, the "next" marker card, held award cards, stat strips, the install card.
- **Ink** (ink): body text and headings.
- **Slate Grey** (muted): secondary text, meta lines, table headers, inactive segments.
- **Hairline** (line) and **Firm Hairline** (line-strong): row dividers inside list cards and tables; line-strong on input hover and chart baselines.

### Named Rules
**The One Strong Surface Rule.** Charcoal is the only dark surface. In any pair or list of tiles, at most one is charcoal, and it marks the headline or the next thing to do (current health, the next-play marker, an award you hold).

**The Glow Not Fill Rule.** Periwinkle appears as small marks (ticks, chips, focus) or as a blurred radial glow behind a face or illustration. It is never the fill of a card or a section.

**The Tone Follows the Marker Rule.** A marker's tone is used for its illustration, its chart line and its progress glow, and nowhere else.

## Typography

**Display Font:** DM Sans (with ui-sans-serif, system-ui, -apple-system, Segoe UI)
**Body Font:** DM Sans (same stack), loaded through `next/font/google` as `--font-sans`

**Character:** One friendly geometric grotesque in two weights that matter: 600 for headings and numbers, 400/500 for everything else. Headings are tight and balanced; numbers are tabular so scores line up.

### Hierarchy
- **Display** (600, clamp 2.25 to 2.875rem, line-height 1, -0.04em): the landing headline only.
- **Headline** (600, clamp 1.875 to 2.375rem, 1.08): page h1, including the home gap sentence ("2.3 points behind Jess").
- **Title** (600, 1.5rem, 1.15): h2; section titles on home and progress step up to 1.75rem; h2 inside cards drops to 1.25rem; h3 is 1.0625rem.
- **Numeral** (600, 2.125rem, line-height 1, -0.03em, tabular): score tile values; the same treatment at 1.375 to 1.75rem for board scores, the score pill, stat tiles and podium scores.
- **Lead** (400, 1.25rem, 1.25, muted): a single line of real context above a page h1 (season and days left, season end date, group name).
- **Body** (400, 0.9375rem, 1.5, -0.005em): running text; ledes cap at 38rem.
- **Label** (500, 0.8125rem): chips, small meta, field captions, table headers. Form labels are 0.875rem 500.

### Named Rules
**The Tabular Score Rule.** Every score, rank, reading, date input and table cell uses tabular numerals.

**The No Caps Rule.** Nothing is uppercase or letter-spaced open; hierarchy comes from size and weight only.

## Layout

One phone-width column. Participant screens (home, standings, log, progress, you, sign-in, landing) sit in a centred column of max 30rem with 1.25rem side gutters and a bottom padding of 7.5rem plus the safe-area inset to clear the floating tab bar. Admin screens use the same shell widened to 64rem, with two- and three-column grids that collapse to one column below 56rem. Below 26rem, paired fields and small grids stack.

The rhythm is 0.75rem between sibling tiles and cards, 1 to 1.25rem inside tiles and cards, 1.5rem under page headers, and 2.5rem before a new section title. Tiles run in two-column grids (score tiles, badge tiles, log cards) or three-column (stat tiles, score summary). Hero zones (neighbours, podium, progress header, landing faces) bleed to the screen edge with negative margins so the glow and side avatars can run off-screen; the shell clips horizontal overflow.

The top app bar holds the brand mark and name, or the screen title, on the left and the viewer's avatar on the right. The tab bar is fixed 1rem above the bottom safe area, centred, max 26rem wide.

## Elevation & Depth

A soft, mostly flat world. White cards carry one ambient shadow so they lift a hair off the warm ground; stone tiles are flat and read by tone alone. The only stronger shadow is under the floating tab bar (and log cards on hover). Depth in hero zones comes from the blurred glow, a frosted score pill and white rings around avatars rather than from shadows.

### Shadow Vocabulary
- **Soft** (`box-shadow: 0 1px 2px rgb(20 20 30 / .04), 0 8px 24px -12px rgb(20 20 30 / .12)`): white cards, list cards, notices, the active segment, round buttons, podium badges.
- **Float** (`box-shadow: 0 16px 36px -14px rgb(20 20 30 / .32)`): the floating tab bar; log cards on hover.
- **Ring** (`box-shadow: 0 0 0 1.5px var(--brand)` and `0 0 0 3px var(--ground), 0 0 0 6px var(--brand)`): marks the viewer's own row or podium photo; `0 0 0 2px var(--brand)` marks a targeted progress block.

### Named Rules
**The Stone Is Flat Rule.** Pale stone tiles never carry a shadow; only white surfaces do.

**The Glow Is Depth Rule.** Hero depth comes from a blurred radial glow (36px blur, 0.3 to 0.55 opacity, grain overlay) behind faces or marker art, not from stacked shadows.

## Shapes

Everything is rounded. Cards and list cards use 24px (1.5rem); tiles, board rows, award and badge tiles use 20px (1.25rem); inputs, notices, checklist rows and inner definition cells use 16px (1rem). Every control that is pressed or toggled is a full pill: buttons, chips, status tags, segmented and range tracks and their segments, marker picker links, the tab bar and its tabs. Avatars, arrow discs, round buttons, badge and award icon discs are circles. Borders are rare: hairlines divide rows inside a list card or table, and white controls carry a 1px hairline; tiles and cards have no border.

Marker illustrations are small soft lit objects (lungs, tape, drop, heart, scale, moon) drawn in SVG with a three-stop body gradient, a darker shade, a blurred gloss highlight, a grain filter and a soft contact shadow.

## Components

### Buttons
Calm pills; the charcoal one is the only loud one.
- **Shape:** full pill (999px), minimum height 2.75rem; large variant 3.5rem tall, full width, 1.0625rem text.
- **Primary:** charcoal fill, white 500 text, 0.55rem 1.25rem padding; hover lifts to `#3a3a3d`.
- **Outline / default:** white fill, 1px hairline, ink text; hover fills with pale stone.
- **Ghost:** no fill or border; hover pale stone. On charcoal cards ghost text turns white and the primary inverts to white with charcoal text.
- **Text button:** brand-ink, 0.875rem, underline on hover. Destructive text uses bad.
- **Press:** scale to 0.97 on active; disabled drops to 45% opacity.
- **Arrow disc:** a 2.25rem charcoal circle with a white right arrow closes every tappable tile; it inverts to white on charcoal tiles.

### Chips
- **Style:** full pill, 0.8125rem 500, 0.2rem 0.65rem padding; text on its own soft tint (good, bad, plain stone).
- **Brand chip:** periwinkle fill with white text, reserved for "Next play" on the next marker card.
- **Status tags:** the same pill at 0.75rem, mapping every review and season state onto good, bad, warn, brand or plain.

### Cards / Containers
- **Corner Style:** 24px for white cards, 20px for tiles.
- **Background:** white cards (panels, list cards, chart card, season card, log form) with the soft shadow; pale stone tiles flat; one charcoal tile per group.
- **Border:** none; rows inside a list card are separated by a hairline.
- **Internal Padding:** 1.25rem for cards, 1rem for tiles, 0.9rem 1.25rem for list rows (min height 4.5rem).

### Score tiles
Two side-by-side tiles at least 8.5rem tall: a muted label top-left, a 2.125rem tabular value bottom-left and an arrow disc bottom-right. Current health is charcoal, improvement is stone. Tiles press to 0.98.

### Marker cards
A stone tile per marker with the name (1.0625rem 600), reading and signed change (green or red by the marker's own direction), a foot line with arrow disc and points, and the marker's illustration on the right in a 6rem column. The next marker to work on becomes the charcoal card and carries the brand "Next play" chip.

### Award cards and badge tiles
Award cards are stone rows with a 2.5rem periwinkle disc holding the award icon; an award you hold turns charcoal. Badge tiles sit two to a row on stone, each with the marker's illustration at 34px (or a verified tick in a white disc) and a 0.875rem 500 title.

### Inputs / Fields
- **Style:** white, 1px hairline, 16px radius, 3.25rem tall, 1rem text, 0.7rem 1rem padding; labels stack above at 0.875rem 500.
- **Hover:** border firms to line-strong.
- **Focus:** border turns periwinkle with a 4px periwinkle-mist halo; no outline.
- **Error / Disabled:** messages in bad at 0.875rem; disabled fields fill with stone and muted text.
- **Choice cards:** stone 20px tiles with a native radio; the checked card turns white with a near-ink border.

### Segmented control
A stone pill track (0.3rem padding) of equal pill segments in muted 500 text; the current segment becomes a white pill with the soft shadow and ink text. The smaller range selector on charts uses the same pattern at 2.25rem.

### Navigation
- **Tab bar:** a fixed white pill with a hairline edge and the float shadow, five 3.25rem tabs (Home, Standings, Log, Progress, You) shown as 22px stroke icons.
- **Active tab:** grows into a charcoal pill and reveals its label (0.9375rem 500); the grow animates flex-grow and colour on the shared ease.
- **Hover / press:** stone fill on hover; scale to 0.96 on press.
- **Marker picker:** a horizontally scrolling row of white outline pills; the current marker is a charcoal pill.

### Neighbours hero (signature)
The viewer's avatar at 128px inside a frosted white ring, centred on a 15rem periwinkle glow with grain, its score in a frosted pill (backdrop blur 12px) overlapping the avatar's bottom edge; the friends above and below sit at 88px, 60% opacity, pushed half off either edge. Rank and a movement chip follow, then the score tiles. The glow drifts slowly (6s) unless reduced motion is set.

### Glow
A blurred (36px) radial-gradient circle placed behind faces, the podium, the progress header and the log grid, overlaid with a fine fractal-noise grain at 55% through a radial mask. Its colour is periwinkle, or the marker's own tone on a marker's progress page; the landing adds one pink companion glow.

## Do's and Don'ts

### Do:
- **Do** keep participant screens in a single column of max 30rem with 1.25rem gutters and room at the bottom for the floating tab bar.
- **Do** use charcoal for exactly one strong surface per group: the primary button, the active tab, the headline tile or the next-play card.
- **Do** make every control a full pill and every card a 20 to 24px rounded rectangle.
- **Do** put text on its own soft tint for status (good on good-soft, bad on bad-soft, warn-ink on warn-soft, brand-ink on brand-soft).
- **Do** give each marker its tone from `src/ui/marker-art.tsx` for its illustration, chart line and progress glow.
- **Do** use tabular numerals for every score, rank and reading.
- **Do** use the blurred glow for depth behind faces and illustrations instead of extra shadows.
- **Do** use a lead line above an h1 only when it carries real context (season, days left, end date, group).

### Don't:
- **Don't** bring back the retired gradient-field look: no lime, no olive, no full-bleed coloured marker fields, no Urbanist.
- **Don't** fill cards or sections with periwinkle; it is for marks and glows.
- **Don't** put shadows on stone tiles or stack more than one shadow level on a screen besides the tab bar.
- **Don't** set labels in uppercase or with open letter-spacing.
- **Don't** use a marker's tone for anything other than that marker.
- **Don't** add label-only lead lines ("Privacy", "Account") above section headings on new surfaces; the heading carries the section.
- **Don't** set small muted text on pale stone or small white text on periwinkle without checking contrast; both pairs fall below 4.5:1.

## Known gaps

- The PWA raster icons in `public/` (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`) still show the retired lime sunrise and have not been redrawn for this world; the brand mark in the app bar is the current mark.
- Lead lines sit above some headings. They come from the owner's prototype. Those that carry real context (home, standings, progress, landing) follow the Lead role above; the label-only ones above section headings on the You screen ("This season", "Privacy", "Account", "Readings and files", "You run this group") and above Awards on standings ("Current holders" / "Final") are carried as-is and are not a pattern for new surfaces.
- Contrast fixed after documentation (2026-11-23): muted is now #626268 (about 4.9:1 on pale stone) and the "Next play" chip uses brand ink #3552c4 behind white text.
- Several glow colours are written as the literal periwinkle hex rather than the brand token.
