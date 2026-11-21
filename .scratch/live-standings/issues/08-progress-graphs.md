# Progress graphs

Status: done
Blocked by: 02

Spec: `../spec.md` — "Graphs", user stories 46–52.

Do:
- Progress page logic (`src/domain/dashboard/progress.ts`) produces per-marker counted-reading series for a range (30d, 90d, 6m, 12m, all time), the baseline value, and the overall-score series from publications. Expired and superseded readings are marked differently or left out.
- Plain SVG graphs on `/progress` (no charting library), range selector, empty state per marker.
- Peer profile graphs follow the privacy preset: full measurements → reading graphs; marker scores → overall-score graph only; score-only → none.

## Comments

- 2026-11-21: Done. `buildMarkerGraphs` / `buildScoreGraph` / `parseGraphRange` in `src/domain/dashboard/progress.ts` (range via `?range=30d|90d|6m|12m|all`, default 90d). Readings in the current snapshot's `currentSelectedIds` are counted (filled dots, joined line); all others, including expired, are hollow "no longer counted"; superseded readings are left out. Baseline line = mean of the `baselineSelectedIds` readings in the reading's own units (waist in cm). Score graph skips updates with no overall score. SVG in `src/ui/line-graph.tsx`; data loaded by `src/server/services/progress-graphs.ts`. `projectPeerProfile` adds `scoreGraph` (marker scores and up) and `markerGraphs` (approved measurements). No migration, no season endpoint dates.
