---
name: Health Leaderboard
description: A private health league for friends, drawn as faces on a warm copper glow over graphite, with smoked-glass cards and crisp hairlines.
colors:
  ground: "#0c0b0a"
  ground-raised: "#181614"
  surface: "rgb(255 255 255 / .05)"
  surface-solid: "#1b1917"
  sunken: "rgb(255 255 255 / .035)"
  raise: "rgb(255 255 255 / .08)"
  ink: "#f4f1ec"
  strong: "#f4f1ec"
  on-strong: "#15120f"
  muted: "#a39d95"
  placeholder: "#8f8981"
  line: "rgb(255 255 255 / .08)"
  line-strong: "rgb(255 255 255 / .16)"
  brand: "#e39a5b"
  brand-ink: "#f0b47e"
  brand-soft: "rgb(227 154 91 / .14)"
  good: "#74d49c"
  good-soft: "rgb(116 212 156 / .12)"
  bad: "#ff8d7e"
  bad-soft: "rgb(255 141 126 / .12)"
  warn-ink: "#f1c46e"
  warn-soft: "rgb(241 196 110 / .12)"
  ambient-bloom: "rgb(201 120 62 / .24)"
  ambient-low: "rgb(150 84 48 / .16)"
  feature-edge: "rgb(227 154 91 / .28)"
  feature-text: "rgb(255 240 225 / .75)"
  copper-deep: "#a8603a"
  marker-sun: "#f5a23d"
  marker-lilac: "#9a6bf0"
  marker-aqua: "#22afc0"
  marker-coral: "#f2766b"
  marker-mint: "#2fb37a"
  marker-blue: "#5b7cf0"
typography:
  display:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.875rem, 8.5vw, 2.25rem)"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 6.4vw, 1.75rem)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.022em"
  title:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.022em"
  numeral:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  lead:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.35
  body:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.005em"
  small:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
  micro:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  control: "0.75rem"
  tile: "0.875rem"
  card: "1.125rem"
  pill: "999px"
spacing:
  hairline: "0.25rem"
  tight: "0.5rem"
  gap: "0.6rem"
  tile: "0.9rem"
  gutter: "1.25rem"
  block: "1.25rem"
  section: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.strong}"
    textColor: "{colors.on-strong}"
    rounded: "{rounded.pill}"
    padding: "0.45rem 1.1rem"
    height: "2.5rem"
  button-primary-large:
    backgroundColor: "{colors.strong}"
    textColor: "{colors.on-strong}"
    rounded: "{rounded.pill}"
    height: "3rem"
    width: "100%"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.45rem 1.1rem"
    height: "2.5rem"
  tab-bar:
    backgroundColor: "rgb(24 22 20 / .72)"
    rounded: "{rounded.pill}"
    padding: "0.3rem"
  tab-active:
    backgroundColor: "{colors.strong}"
    textColor: "{colors.on-strong}"
    rounded: "{rounded.pill}"
    height: "2.75rem"
  card-glass:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "1.125rem"
  tile-glass:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    padding: "0.9rem"
  tile-feature:
    backgroundColor: "linear-gradient(150deg, rgb(227 154 91 / .32), rgb(140 74 42 / .2) 55%, rgb(255 255 255 / .04))"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    padding: "0.9rem"
  input:
    backgroundColor: "rgb(255 255 255 / .04)"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.6rem 0.9rem"
    height: "2.875rem"
  segmented-active:
    backgroundColor: "rgb(255 255 255 / .12)"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "2.25rem"
---

# Design System: Health Leaderboard

## Overview

**Creative North Star: "Faces in Warm Light"**

The board is about people, not dials. Home puts your own face in the middle of a warm copper glow on a graphite ground, with the friends just above and below you half off the screen on either side, and the page title is one sentence about the gap to the next place. Everything else is a quiet, precise frame: smoked-glass cards with crisp hairline edges, light ink type, and a single light pill for the thing you act on.

Reference made binding by the owner on 2026-11-27: Nixtio's "Longevity & Biological Age Tracking Mobile App" (Dribbble shot 27883915), for its dark graphite ground, translucent dark cards, warm amber and copper light, thin outline controls and light action pills. The owner asked for Manrope, a sleek and minimal finish with nothing soft or playful, tighter type and component scale (especially standings), and subtle glassmorphism. Layout, structure, features and navigation are unchanged from the earlier prototype-based build; only the visual system was replaced.

It is a phone-first PWA. Participant screens are a single column no wider than 30rem with a fixed floating glass tab bar; admin screens widen to 64rem.

**Key Characteristics:**
- Graphite ground lit by a fixed copper bloom at the top and a dimmer one bottom right.
- Glass surfaces: 5% white fill, 22px backdrop blur, a 1px 8% white hairline.
- One warm accent (copper `#e39a5b`), used for marks, glows and the feature surface.
- One light strong surface (`#f4f1ec` with near-black text): primary buttons, the active tab, the active marker pill, the first-place badge.
- Manrope throughout, 600 for headings, 700 for numerals, tabular figures everywhere a number is read.
- Tight radii: 12 / 14 / 18px for fields, tiles and cards; pills only for buttons, chips, tabs and segmented tracks.

## Colors

### Primary
- **Copper** (brand): focus rings, verified ticks, the "Next play" chip fill, timeline dots, the viewer's podium ring, the season bar, chart lines for the overall score, and every glow.
- **Light Copper** (brand-ink): text on copper tint (verified tags, counts, text buttons, notices).
- **Copper Mist** (brand-soft): tint behind brand-ink text; the 3px field focus halo.
- **Feature surface**: a 150° copper-to-umber gradient over glass with a copper hairline (`feature-edge`). Text on it uses `feature-text` for secondary lines. This replaces the old charcoal "headline" tile.

### Neutral
- **Graphite** (ground) is the default page, theme and PWA colour. **Raised graphite** is the fallback for glass where `backdrop-filter` is unsupported.
- **Glass** (surface), **Sunken** and **Raise** are white at 5%, 3.5% and 8%: cards, inner cells, hovers and neutral chips.
- **Ink** for text and headings; **Muted** (about 7:1 on graphite) for secondary text; **Placeholder** for field hints.
- **Hairline** and **Firm Hairline** (white at 8% and 16%) for every border and divider.

### Light mode
A sun/moon toggle in the top bar switches to light mode; until someone picks, the app follows the device setting, and the choice is saved per device. Light mode keeps the same roles on a warm off-white ground (`#f6f2ec`): every token is redefined under `:root[data-theme="light"]` in `globals.css`, with `--tint` (the rgb triple behind hairlines, glass and hovers) flipping from white to dark brown. Dark graphite stays the default and the reference; design a screen in dark first, then check it in light.

### Status
Good, bad and warn are bright tones on 12% tints of themselves, tuned for a dark ground.

### Marker tones
Each marker keeps its four-stop tone in `src/ui/marker-art.tsx`: `a` for its chart line, progress glow and the wash inside its icon disc; `tint` for its icon stroke. The pink secondary stops on coral and lilac were replaced with warm orange and indigo.

### Named Rules
**The One Strong Surface Rule.** The strong pill (light in dark mode, near-black in light mode) marks the single thing to act on in a group: the primary button, the active tab, the selected marker, the current admin section. Nothing else uses it.

**The One Feature Rule.** In any pair or list of tiles, at most one uses the copper feature surface, and it marks the headline or the next thing to do (current health, the next-play marker, an award you hold).

**The Glow Not Fill Rule.** Copper appears as marks, a feature gradient, or a blurred glow. It never fills a card at full strength.

## Typography

**Font:** Manrope, loaded through `next/font/google` as `--font-sans`, with system sans fallbacks.

### Hierarchy
- **Display** (600, clamp 1.875 to 2.25rem, -0.035em): the landing headline only.
- **Headline** (600, clamp 1.5 to 1.75rem, 1.15): page h1, including the home gap sentence.
- **Title** (600, 1.125rem): h2; inside cards h2 drops to 1.0625rem; h3 is 0.9375rem.
- **Numeral** (700, 1.625rem, tabular): score tiles. Scaled versions: score summary 1.375rem, stat tiles 1.25rem, score pill and stat strip 1.125rem, podium score 1.0625rem, board score 1rem.
- **Lead** (500, 0.875rem, muted): one line of real context above an h1.
- **Body** (400, 0.875rem, 1.5). Inputs stay at 1rem so iOS does not zoom.
- **Small** (0.8125rem) for meta and supporting lines; **Label** (600, 0.75rem) for chips and captions; **Micro** (600, 0.6875rem) for status tags and movement chips.

### Named Rules
**The Tabular Score Rule.** Every score, rank, reading and date input uses tabular numerals.

**The No Caps Rule.** Nothing is uppercase or letter-spaced open.

## Layout

Unchanged from the previous build: a 30rem phone column with 1.25rem gutters, 6.5rem plus safe-area bottom padding to clear the tab bar, and a 64rem admin shell whose grids collapse below 56rem. The rhythm is tighter: 0.4 to 0.6rem between sibling tiles and rows, 0.9 to 1.125rem inside tiles and cards, 1.25rem under page headers, and 2rem before a new section.

## Elevation & Depth

Depth comes from light and translucency, not stacked shadows. The ambient copper bloom sits on a fixed layer behind everything, and glass cards blur it. Cards carry one soft shadow (an inset 4% top highlight plus a long, low black drop); the tab bar carries the float shadow. Hero zones add a 40px-blurred copper glow with a fine grain overlay.

## Shapes

Fields and inner cells use 12px, tiles and rows 14px, cards 18px. Buttons, chips, status tags, tabs, segmented and range tracks, and marker picker links are full pills. Avatars, arrow discs and badge discs are circles. Every surface has a 1px hairline; none is borderless.

## Components

- **Buttons:** primary is the light pill (2.5rem; large 3rem, full width). Default and outline are glass pills with a firm hairline. Ghost has no fill. Press scales to 0.97.
- **Arrow disc:** a 2rem outline circle with an ink arrow; on a feature tile it becomes the light pill disc.
- **Tab bar:** a fixed glass pill (smoked 72% graphite, blur, hairline) with five 2.75rem tabs; the active tab grows into the light pill with its label.
- **Segmented control:** a sunken pill track; the active segment is white at 12% with an inner hairline.
- **Inputs:** 4% white, firm hairline, 12px radius, 2.875rem tall; copper border and halo on focus. Native date pickers are inverted to read on dark.
- **Neighbours hero:** the viewer at 112px inside a thin glass ring on a copper glow, with the score in a smoked-glass pill; neighbours at 72px and 50% opacity.
- **Standings:** podium avatars 96 / 72px with a 1.5rem number badge (light for first place); board rows are compact glass rows with 36px avatars; the viewer's row is copper-tinted with a copper hairline.
- **Marker icons:** one line glyph per marker (lungs, a measure over a ruler, a drop, a heart with a trace, a body-composition scale, a moon, a weight) drawn on a 24-unit grid with 1.5 round strokes in the marker's tint, centred on a glass disc with a radial wash of the marker tone and a hairline edge. No fills, gloss, grain or cast shadows.
- **Avatars:** initials sit on muted earth and slate duotones (copper, slate, sand, sage, clay, dusk, umber, teal), keyed by participant id.

## Do's and Don'ts

### Do:
- **Do** put every card and tile on glass with a hairline.
- **Do** use the light pill for exactly one action per group, and the copper feature surface for at most one tile per group.
- **Do** keep numbers tabular and sized by the numeral scale above.
- **Do** theme browser surfaces (selection, caret, scrollbars, date pickers, option lists) from the palette.

### Don't:
- **Don't** bring back the old periwinkle light design, pink-violet gradients or DM Sans. Light mode is the warm off-white variant above, not that.
- **Don't** use radii above 18px on rectangles, or oversized type for emphasis; weight and the feature surface carry it.
- **Don't** stack shadows; the tab bar is the only floating element, apart from the theme toggle on screens that have no top bar.
- **Don't** put small muted text on the feature gradient; use `feature-text`.

## Known gaps

- The PWA raster icons in `public/` still show the retired lime sunrise; replacing them is asset work for the owner.
- Several glow colours are written as the literal copper hex rather than the brand token.
