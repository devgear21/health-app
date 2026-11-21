---
name: Health Leaderboard
description: A private health competition among friends, drawn as coloured fields of readings pinned to a figure.
colors:
  ground: "#f5f5f5"
  surface: "#ffffff"
  sunken: "#ededeb"
  ink: "#1f2016"
  muted: "#5f614d"
  line: "#dfe0d5"
  line-strong: "#c4c6b6"
  lime: "#d8f20a"
  lime-bright: "#e6fb3a"
  lime-soft: "#f1f8c4"
  green: "#4a6630"
  mint: "#e4edd6"
  red: "#9c3524"
  red-soft: "#f6e3dd"
  amber-ink: "#6f4d0c"
  amber-soft: "#f8ecc8"
  blue-ink: "#3a4a66"
  blue-soft: "#e4e8f0"
  field-sage-a: "#62803e"
  field-sage-b: "#4a6630"
  field-sage-bloom: "#b9d491"
  field-amber-a: "#a06a2b"
  field-amber-b: "#7c5a30"
  field-amber-bloom: "#edc26a"
  field-clay-a: "#a65f48"
  field-clay-b: "#5c686e"
  field-clay-bloom: "#f3ab8c"
  field-olive-a: "#77713f"
  field-olive-b: "#57602a"
  field-olive-bloom: "#cfc98f"
  field-taupe-a: "#7a6d5f"
  field-taupe-b: "#5d554b"
  field-taupe-bloom: "#d6c9b8"
  field-dusk-a: "#5c6a78"
  field-dusk-b: "#454f5c"
  field-dusk-bloom: "#b4c1cf"
  field-ink-a: "#2a2b1f"
  field-ink-b: "#1f2016"
  field-ink-bloom: "#6f7a4c"
typography:
  display:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "clamp(2.5rem, 9vw, 4.5rem)"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "clamp(2rem, 6vw, 3rem)"
    fontWeight: 400
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  subtitle:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.5
  caption:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
  numeral:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "2.25rem"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  numeral-hero:
    fontFamily: "Urbanist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "3.25rem"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
rounded:
  field: "1.75rem"
  panel: "1.5rem"
  control: "0.9rem"
  chip: "0.45rem"
  pill: "999px"
spacing:
  tile-gap: "0.6rem"
  stack: "1rem"
  field-pad: "1rem"
  gutter: "1.25rem"
  gutter-wide: "2rem"
components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 1.2rem"
    height: "2.75rem"
  button-primary:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 1.2rem"
    height: "2.75rem"
  button-primary-hover:
    backgroundColor: "{colors.lime-bright}"
    textColor: "{colors.ink}"
  button-disabled:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.muted}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.6rem 0.8rem"
    height: "2.9rem"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "1.25rem"
  marker-field:
    backgroundColor: "{colors.field-sage-b}"
    textColor: "{colors.surface}"
    rounded: "{rounded.field}"
    padding: "{spacing.field-pad}"
    height: "13.5rem"
  status-chip:
    backgroundColor: "{colors.mint}"
    textColor: "{colors.green}"
    rounded: "{rounded.chip}"
    padding: "0.2rem 0.5rem"
  tab-bar:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "1.6rem"
    padding: "0.45rem"
  tab-add:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.ink}"
    rounded: "1.15rem"
    size: "3.25rem"
  board-sort-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 0.95rem"
---

# Design System: Health Leaderboard

## Overview

**Creative North Star: "The Pinned Scoreboard"**

Your body's readings are the scoreboard. The home screen pins the score and current health to a soft drawn head-and-shoulders figure with glowing lime pins and hairline leaders, then lays each of the six markers out as its own coloured field. Everything else in the app (board, progress, forms, admin) is the quiet half of the same world: white hairline-bordered panels on a near-white dotted ground, with colour arriving only where a marker, the season or a headline number does. (The North Star name is the documenter's summary of the build and has not been confirmed by the owner.)

The look is pinned by the owner to the Dribbble shot "Neka UI – Health Monitoring Mobile App Design" by RonDesignLab. That shot is the reference for the look only: its name, logo and photography are not used, and the hero is a drawn figure, never a photograph. The field gradients are deliberately pitched deeper than the reference so white type keeps its contrast.

It is phone-first. Density is generous on the home screen (two columns of tall fields) and compact on working screens (tables, definition lists, stacked forms). Type is one light geometric sans throughout; large numerals are thin, labels are medium, nothing is uppercase.

**Key Characteristics:**
- Near-white ground with a faint 14px dot grid.
- Grainy gradient fields, each lit by one soft bloom in the top-right corner, carrying white type and hairline white line drawings.
- One lime accent, reserved for "now", the active tab and the primary action.
- Warm olive-black ink instead of neutral black.
- Thin large numerals, tabular figures, medium sentence-case labels.
- Flat white panels with hairline borders; one shadow, used sparingly.
- Readings pinned to a drawn figure as the signature move.

## Colors

A warm, slightly olive neutral set with one acid lime accent, and six muted earth-and-slate gradient fields that belong to the markers.

### Primary
- **Signal Lime** (`lime`): the one accent. Fills the primary button, the add-a-reading tab, the season strip's "Now" tag, the active-tab dot, the pin dots on the figure, the dot on every line drawing, timeline dots, and the outer ring of the focus indicator. Always a fill with ink on top.
- **Bright Lime** (`lime-bright`): hover state of lime fills. A literal in the stylesheet, not a custom property.
- **Lime Wash** (`lime-soft`): "this is yours / this is next": the viewer's own row on the board, the improve-next note, a selected choice card, held category awards, count pills.

### Secondary
- **Field Green** (`green`): text links, verified marks, positive rank movement, avatar initials, checkbox and caret colour. Also the deep stop of the sage field.
- **Mint** (`mint`): avatar discs, positive status chips, success and notice panels.

### Tertiary
The marker fields. Each is a pair of gradient stops (`-a` to `-b` at 165deg) plus a bloom colour (radial, 78% opacity, centred top-right). They are fixed to markers; see The Marker Livery Rule.
- **Sage** (`field-sage-*`): VO₂ max; also the default field and the peer profile's headline score.
- **Amber** (`field-amber-*`): waist-to-height.
- **Clay to Slate** (`field-clay-*`): HbA1c. The only field whose stops change hue.
- **Olive** (`field-olive-*`): blood pressure.
- **Taupe** (`field-taupe-*`): body fat.
- **Dusk** (`field-dusk-*`): sleep.
- **Ink Field** (`field-ink-*`): non-marker notices that need a field (the landing page's synthetic-data note).

### Neutral
- **Dotted Ground** (`ground`): page background, under a dot grid of ink at 7.5% opacity, 1px dots on a 14px pitch.
- **Surface** (`surface`): panels, inputs, default buttons, white type on fields.
- **Sunken** (`sunken`): inset areas: the brand tile, empty states, sub-forms, marker chips, the sort control's track, callout chips.
- **Olive Ink** (`ink`): all primary text, the floating tab bar, the active sort pill, the settings data bar, operations summary tiles, hover borders.
- **Muted Olive** (`muted`): secondary text, table headers, captions.
- **Hairline** (`line`) and **Strong Hairline** (`line-strong`): panel borders and row dividers; input and default-button borders.
- **Status pairs**: `red` on `red-soft` (removed, rejected, failed, errors, destructive text), `amber-ink` on `amber-soft` (provisional, pending, expired evidence, coverage), `blue-ink` on `blue-soft` (accepted), muted on sunken (superseded).

### Named Rules
**The One Lime Rule.** Lime means now, active, or the one thing to do next. It is always a fill with ink text or an ink icon on it, never text on a light surface, and there is no second accent.

**The Marker Livery Rule.** Each marker keeps one field and one line drawing everywhere it appears (`src/ui/marker-style.ts`): VO₂ max is sage with waves, waist-to-height is amber with a dome, HbA1c is clay with arcs, blood pressure is olive with an orbit, body fat is taupe with rings, sleep is dusk with a fan. A marker is recognisable before it is read; never restyle one, and never reuse a marker's field for something else.

**The Deeper-Than-Reference Rule.** Fields carry white type, so they are pitched darker than the Neka reference. Keep type on the body of the gradient; the bloom is a top-right highlight, not a place for small text.

## Typography

**Display Font:** Urbanist (variable, via `next/font`, exposed as `--font-sans`; falls back to ui-sans-serif, system-ui)
**Body Font:** Urbanist
**Label/Mono Font:** Urbanist for labels. A system monospace stack appears only in admin configuration textareas and code blocks.

**Character:** One light geometric sans doing everything. Hierarchy comes from size and weight contrast (300 against 500 and 600), tight negative tracking on anything large, and tabular figures wherever numbers line up.

### Hierarchy
- **Display** (300, clamp(2.5rem, 9vw, 4.5rem), line-height 1, -0.04em): the landing headline only, with its second sentence at 500.
- **Headline** (400, clamp(2rem, 6vw, 3rem), 1.05, -0.03em): page titles. The home greeting drops to 1.5rem so the figure leads.
- **Title** (400, 1.5rem, 1.15, -0.02em): section headings; 1.375rem inside panels, 1.25rem on the home screen and progress blocks.
- **Subtitle** (600, 1.0625rem, 1.3): item headings inside a section.
- **Body** (400, 0.9375rem, 1.5): running text. Ledes are 1rem in muted, capped at 38rem; landing paragraphs cap at 60ch.
- **Label** (500, 0.875rem): meta lines under titles, tab labels (0.6875rem on the phone bar), field names (1rem on fields). Form labels and buttons are 600.
- **Caption** (400, 0.8125rem, muted): table headers, helper text, timestamps. Chips are 0.75rem at 600.
- **Numeral** (300, -0.03em, line-height 1, tabular): 3.25rem for the score, 2.25rem for secondary headline numbers, 2rem on marker fields and operations tiles, 1.5rem for ranks and the active board column.

### Named Rules
**The Light Numeral Rule.** Any number at 1.5rem or larger is weight 300 with negative tracking and tabular figures. Emphasis on small numbers (points earned, definition values) is 600 at body size, never a heavier large numeral.

**The Sentence Case Rule.** Labels, tabs, buttons and chips are sentence case or lowercase. The stylesheet contains no uppercase transform and no letter-spaced caps; status chips are capitalised by `text-transform: capitalize` only.

## Layout

Phone-first, single column, centred in a 72rem container with a 1.25rem gutter and 7.5rem of bottom padding to clear the floating tab bar. There are two breakpoints.

- **From 56rem:** the gutter becomes 2rem; the tabs leave the bottom of the screen and sit inline in the top bar beside the brand; the home screen splits into a sticky lead column (up to 27rem: greeting, pinned figure, season strip, notes) and a content column; marker fields go from two columns to three; the landing hero becomes two columns; panel padding grows from 1.25rem to 1.5rem.
- **Below 56rem:** every two-column working layout (settings, seasons, history, imports, operations) and every inline form collapses to one column; four-column definition lists become two; the board table becomes a two-column grid per row showing only the active score column, with marker chips flattened to plain inline text.
- **Below 32.5rem:** paired fields, badge and award grids and photo settings stack; the auth card padding drops from 2rem to 1.5rem.

Rhythm: tiles and chips sit 0.6rem apart, panels and form rows 1rem apart, sections 1.5rem to 2rem apart. Rows inside panels are separated by hairlines with 0.75rem to 1rem of vertical padding rather than by nested cards. Touch targets are at least 2.75rem tall (buttons, tabs, sort pills, inputs at 2.9rem).

The pinned figure and its two callouts share one 390 by 400 box (max 30rem wide), positioned in percentages, so the leaders always meet their text at any width.

## Elevation & Depth

Flat by default. Depth comes from three materials rather than a shadow scale: the dotted ground, white panels separated from it by a hairline, and sunken insets. Colour fields are the only raised-feeling surfaces, and they get that from gradient, bloom and grain, not from shadow.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 1.1rem 2.4rem -1.2rem rgba(31, 32, 22, .28)`): the single shadow token. On the floating tab bar on phones (removed when it docks into the top bar), the sign-in card, and a marker field while hovered (with a 3px lift).
- **Bead** (`filter: drop-shadow(0 3px 4px rgba(31, 32, 22, .28))`): the glass beads of the two pins on the figure.
- **Focus ring** (`outline: 2px solid ink; outline-offset: 2px; box-shadow: 0 0 0 5px lime`): every focusable element. On the dark tab bar the same ring is built from two box-shadows.

### Named Rules
**The One Shadow Rule.** Panels, tables, chips and buttons carry no shadow. A shadow means the element is floating over content (tab bar, sign-in card) or answering the pointer (marker field hover).

**The Frost-On-Colour Rule.** The frosted white tile (16% white, 8px blur, 22% white hairline) exists only on a coloured field. The one other blurred surface is the ink tab bar (ink at 92%, 14px blur). Neither appears on the white ground.

## Shapes

Soft and large. Fields and the sign-in card take the biggest corner (1.75rem, 28px); panels and dark tiles 1.5rem; controls, insets and notes 0.9rem; status chips are small boxes (0.45rem); buttons, sort pills, award pills and count pills are full pills; avatars and pin beads are circles. The tab bar is 1.6rem with 1.15rem tabs nested inside, and the season strip (1.3rem) nests inside its 1.75rem tray the same way: an inner radius is always smaller than the one that holds it.

Borders are 1px hairlines; there are no thick rules or side stripes. Line drawings and icons share one hairline language: line art is 1px non-scaling white stroke at 78% opacity with one lime dot; icons are 1.5px round-capped strokes on a 24px grid; the brand mark is 1.4px.

Every field is clipped and carries the same noise texture (`--grain`, soft-light, 55% opacity) over its gradient.

## Components

### Buttons
- **Shape:** full pill (999px), at least 2.75rem tall, 0.55rem by 1.2rem padding, 600 weight.
- **Primary:** lime fill, lime border, ink text. Hover brightens the fill and turns the border ink.
- **Default:** white fill with a strong hairline border; hover turns the border ink. **Ghost** is the same at 70% white so the dot grid shows through.
- **On ink:** transparent with a 50% white border and white text (settings data bar).
- **Press / Disabled:** press scales to 0.97; disabled is sunken fill, hairline border, muted text.
- **Text button:** green, underlined, 600, 0.875rem; red when destructive.
- **Transitions:** 0.2s on `cubic-bezier(.16, 1, .3, 1)` for transform, background and border.

### Chips
- **Status chip:** small box (0.45rem radius), 0.75rem at 600, tinted background with matching dark text: mint for good, red-soft for removed or failed, amber-soft for pending, blue-soft for accepted, sunken for superseded.
- **Marker chip:** sunken box with muted text; on phones in the board it flattens to plain inline text.
- **Award pill:** white pill with hairline border and a leading icon; lime wash when it is a category award the viewer holds.
- **Callout chip:** sunken box (0.35rem) under each pinned number.

### Cards / Containers
- **Panel:** white, 1px hairline, 1.5rem radius, 1.25rem padding (1.5rem from 56rem), no shadow.
- **Inset:** sunken fill, 0.9rem radius, no border, for empty states, sub-forms and notes.
- **Dark tile:** ink fill, white text, 1.5rem radius, for operations numbers and the settings data bar.
- **Progress block:** a white 1.75rem card whose header is the marker's field (5.25rem minimum, line art cropped at the right), followed by a four-column definition list. When targeted by a link it takes an ink border and a 3px lime ring.

### Inputs / Fields
- **Style:** white, strong hairline border, 0.9rem radius, 2.9rem minimum height; labels sit above at 0.875rem 600.
- **Hover / Focus:** border darkens to muted on hover; focus uses the global ink-and-lime ring. Caret, checkboxes and radios are green.
- **Error / Disabled:** messages in red at 0.875rem under the form; disabled fields are sunken with muted text.
- **Choice card:** a bordered 0.9rem row with a radio and a two-line label; selected is lime wash with an ink border.

### Navigation
- **Top bar:** brand tile (2.75rem sunken square, 0.9rem radius, hairline mark) and the product name at 1.0625rem 600.
- **Tabs, phone:** a floating ink bar (92% opacity, 14px blur, 1.6rem radius, float shadow) centred 0.9rem above the bottom edge, at most 24rem wide. Five destinations as icon over 0.6875rem label; inactive at 72% white. The current tab gets a 12% white tile and a lime dot in its corner. The middle tab, add a reading, is a lime tile with an ink plus and no visible label.
- **Tabs, from 56rem:** the same bar, static in the top bar, icon beside 0.875rem label, add tab showing its label.
- **Sort control (board):** a sunken pill track holding pill links; the current one is ink with white text.

### Marker Field
The home screen's unit. A full-card link, at least 13.5rem tall, 1rem padding, in the marker's own field. Top: marker name (1rem, 500) with a small verified or self-reported line, and a frosted arrow tile. Middle: the marker's line drawing at 4.5rem. Bottom: the reading as a 2rem light numeral with its unit small beside it, the baseline-to-current change, then a foot row above a 28% white hairline with the marker score and the points it contributes. Hover lifts 3px and adds the float shadow over 0.35s; press scales to 0.985.

### Pinned Figure
A blurred head-and-shoulders silhouette drawn in SVG as four layers over one path: a warm dark-to-stone vertical tone, a rim light falling from the right along the profile and near shoulder, a lighter neck, and a dark crown. A light dithering grain inside the shape keeps the long tonal ramp from banding, and a mask fades the figure out at the bottom and sides. Two pins (lime glow, glass bead with a white edge, lime dot) sit on the shoulder and chest; a 1px ink leader at 34% runs from each to a callout: a light numeral above the line, a medium lowercase label and a sunken chip below it. The right callout holds the score at the largest size. Used on the home screen with live values and on the landing page with an "Illustrative example" caption. On load the pin dots settle from 2.6x scale over 1.4s; this is skipped under reduced motion.

### Season Strip
A 4.5rem sage field (a lighter sage than the VO₂ field: `#7d9c58` to `#56723a`, bloom `#c3dc9c`) nested in a pale brushed tray. Four tick dates run along the bottom, white dots mark each score update, a lime tab marks the left edge, and a lime "Now" tag sits at today's position, wiping in over 0.9s on load. Date labels belong on the lower, deeper edge of the strip.

### Board Table
A plain table inside a panel: a light 1.5rem rank numeral with movement beneath, avatar and name with marker chips, and right-aligned score columns in muted text, with the active sort column promoted to a 1.5rem light numeral in ink. The viewer's row is lime wash with 0.9rem rounded ends. Unranked rows are muted.

## Do's and Don'ts

### Do:
- **Do** give each marker its own field and drawing from `src/ui/marker-style.ts` wherever it appears, and nothing else that livery.
- **Do** keep lime as a fill for now, active and the primary action, with ink on top.
- **Do** set large numbers at weight 300 with negative tracking and tabular figures.
- **Do** build working screens from flat white panels, hairline row dividers and sunken insets on the dotted ground.
- **Do** keep white type on the deeper body of a field and let the bloom sit top-right behind the frosted tile.
- **Do** keep every tap target at least 2.75rem tall and design the phone layout first; move the tabs into the top bar at 56rem.
- **Do** use the single easing `cubic-bezier(.16, 1, .3, 1)`, 0.2s for state changes and 0.35s for a field lifting.

### Don't:
- **Don't** use a photograph for the hero or anywhere a figure is needed; the figure is drawn.
- **Don't** use Neka's name, logo or photography; the reference is for the look only.
- **Don't** set lime as text or as a thin line on a light surface.
- **Don't** add a second accent colour or recolour a marker.
- **Don't** put shadows on panels, tables, chips or buttons.
- **Don't** use frosted tiles on the white ground.
- **Don't** uppercase or letter-space labels.
- **Don't** animate on load beyond the pins settling and the Now tag arriving; everything else only answers hover and press.
