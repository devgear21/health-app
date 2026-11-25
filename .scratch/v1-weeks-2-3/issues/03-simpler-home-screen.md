# Simpler home screen with "What to improve next"

Status: done
Blocked by: 01

Spec: `../spec.md`, "Home screen".

Today `src/app/dashboard/page.tsx` has about 8 sections, including raw status words, a published-snapshots table and recent measurements.

Do:
- Use the section order in the spec. Headline "Your score" = Overall.
- Marker rows show:
  - current reading
  - marker score
  - change in reading units since baseline (needs the baseline value in the trace)
  - contribution to Your score using the configured split (`weightedImprovement` is already in the trace)
  - a "missing" state for an uncovered marker
- The contributions add up to the headline.
- "What to improve next": the marker with the largest `weight × (100 − score)`. If a marker is uncovered, point at that first.
- Move the snapshots table and recent measurements to a new `/history` page. Turn the status tile and "why not ranked" block into one plain sentence, shown only when relevant.
- Rows link to the Progress page (issue 05).

## Comments

2026-11-15: Done, checked in a browser against synthetic data.
- The engine now records the combined reading behind each window's score on `MarkerEvidence.reading`: median VO₂, waist-to-height ratio, HbA1c, average blood pressure "s/d", body fat, mean sleep hours.
- `src/domain/dashboard/home.ts` holds `buildHomeMarkers()` (reading, change in units, score, contribution to Your score) and `improveNext()`, which points at a missing marker first, otherwise at the largest `weight × (100 − score) × health share`.
- `/dashboard` rewritten in the spec's order. Snapshots and readings moved to the new `/history` page.
- Marker rows link to `/progress#<marker>`, which arrives with issue 05.
- Snapshots from before this change have no readings, so counted rows show "—" for them.
