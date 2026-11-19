# Progress graphs

Status: ready-for-agent
Blocked by: 02

Spec: `../spec.md` — "Graphs", user stories 46–52.

Do:
- Progress page logic (`src/domain/dashboard/progress.ts`) produces per-marker counted-reading series for a range (30d, 90d, 6m, 12m, all time), the baseline value, and the overall-score series from publications. Expired and superseded readings are marked differently or left out.
- Plain SVG graphs on `/progress` (no charting library), range selector, empty state per marker.
- Peer profile graphs follow the privacy preset: full measurements → reading graphs; marker scores → overall-score graph only; score-only → none.
