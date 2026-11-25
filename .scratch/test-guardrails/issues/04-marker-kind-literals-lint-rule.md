# Lint rejects hand-written marker-kind mappings in pages

Status: ready-for-agent
Category: enhancement
Severity: medium
Source: retro of the live-standings session, 2026-11-25

## Report

Scored markers (`vo2`, `waist_height`) are stored as different measurement kinds (`vo2_max`, `waist_circumference`). The mapping lives in `sourceMarkers` in `src/domain/policies/markers.ts`, but review of the live-standings work found it copied inline in the progress page and the log page, and missing on the dashboard, which broke the "Log a new reading" link for those two markers. The fix added `logReadingHref` and `scoredMarkerFor`; nothing stops the next copy.

The literals are legitimate in contracts, normalisation, CSV import and the log form itself (`src/app/measurements/new/`), which work with measurement kinds directly.

## Agent Brief

**Category:** enhancement
**Summary:** ESLint reports the string literals `"vo2_max"` and `"waist_circumference"` in UI code that works with scored markers.

**Desired behavior:**
- A `no-restricted-syntax` (or equivalent) rule flags those literals in `src/app/**` and `src/ui/**`, except `src/app/measurements/new/**`.
- The message says to use `sourceMarkers`, `logReadingHref` or `scoredMarkerFor` from `@/domain/policies/markers`.

**Acceptance criteria:**
- [ ] `pnpm lint` passes on the current tree.
- [ ] Adding `` href={`/measurements/new?marker=${marker === "vo2" ? "vo2_max" : marker}`} `` to `src/app/progress/page.tsx` fails lint with that message.
- [ ] Contracts, domain and `src/app/measurements/new/**` are unaffected.

**Out of scope:**
- Renaming measurement kinds or scored markers.
