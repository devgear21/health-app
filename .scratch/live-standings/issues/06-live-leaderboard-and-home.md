# Live leaderboard and home screen

Status: ready-for-agent
Blocked by: 03

Spec: `../spec.md` — "Leaderboard and home screen" and "Seasons" ("Season starting"), user stories 14–17, 20, 21, 28, 30, 31.

Do:
- Leaderboard projection (`src/domain/leaderboard/projection.ts`): movement against the publication seven days earlier (fallback: earliest), labelled "this week". Unranked/Incomplete reasons include "<Marker> expired", marker name only, never a value. Category awards labelled as current holder until final.
- Leaderboard and home show when they were last updated.
- "Season starting" state before the baseline window closes: checklist of what each marker still needs for a baseline.
- Home screen lists markers expiring in the next seven days with their expiry date.
- Personal-best badge still means "higher than every earlier publication this season".

Not here: streak display (07), notices (05).
