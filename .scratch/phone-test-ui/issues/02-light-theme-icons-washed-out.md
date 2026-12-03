# Light theme: marker icons and member avatars are almost invisible

Status: done
Category: bug
Severity: medium
Source: phone test, 2026-12-02 (screenshots `WhatsApp Image 2026-12-02 at 11.56.27 AM.jpeg` and `... 10.02.04 AM (1).jpeg`, iPhone, light theme)

## Report

In the light theme:

1. **Home > Your markers**: the round icon on each marker card (VO₂ max, Waist-to-height, HbA1c, Resting heart rate, Body fat, Sleep) shows as a pale coloured blur. You can barely see the glyph inside it (the shoe, drop, heart, moon and so on).
2. **Members & invitations > Members**: the avatar initials ("AB", "JO") are white on the light page, with no visible circle behind them, so they can't be read.

## Where to look

- `src/ui/marker-art.tsx` (`MarkerArt`) was drawn for the dark theme. Its glass fill and rim are hard-coded white (`rgb(255 255 255 / .04)`, `#fff` rim stroke), the tone wash is low opacity (`.34` → `.04`), and the glyph stroke uses `tone.tint`, which is a light pastel. On the light `--ground` (`#f6f2ec`) all of these fade out. The icons need light-theme values: a darker glyph stroke (for example a deeper shade of each tone), a stronger wash, and a dark rim. Use CSS variables or a `[data-theme="light"]` rule rather than separate components.
- `.mini-avatar` in `src/app/globals.css:354` sets a copper gradient with `color: #fff`, but the screenshot shows no circle, so a later rule (or the light theme block at `:root[data-theme="light"]`, line ~52) probably overrides the background. Find what wins in light mode and give the initials a readable contrast (WCAG AA, 4.5:1).
- While you're in there, check the other places that use `MarkerArt` (the progress hero, Add reading) and any other icon that uses white or pastel strokes, in light mode.

## Done when

- In light mode, every marker icon's glyph is clearly visible against its card, and the dark theme looks the same as before.
- Member avatar initials are readable in both themes.

## Comments

2026-12-02: `MarkerArt` now takes its colours from CSS variables (`.marker-art` in `globals.css`). In light mode the glyph uses the tone's `ink`, the wash is stronger, the glass is whiter and the rim uses the tone colour. Dark mode is unchanged. Checked on Home in Chromium (both themes) and WebKit (light). Couldn't reproduce the blank `.mini-avatar`: it shows its copper gradient in Chromium and WebKit, even with the old overflowing CSS. Added a solid `#8f5733` background behind the gradient anyway, so the initials stay readable if the gradient doesn't paint. If it still happens on the phone after a fresh build, reopen.
