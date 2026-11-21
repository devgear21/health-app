# Live leaderboard and home screen

Status: done
Blocked by: 03

Spec: `../spec.md` — "Leaderboard and home screen" and "Seasons" ("Season starting"), user stories 14–17, 20, 21, 28, 30, 31.

Do:
- Leaderboard projection (`src/domain/leaderboard/projection.ts`): movement against the publication seven days earlier (fallback: earliest), labelled "this week". Unranked/Incomplete reasons include "<Marker> expired", marker name only, never a value. Category awards labelled as current holder until final.
- Leaderboard and home show when they were last updated.
- "Season starting" state before the baseline window closes: checklist of what each marker still needs for a baseline.
- Home screen lists markers expiring in the next seven days with their expiry date.
- Personal-best badge still means "higher than every earlier publication this season".

Not here: streak display (07), notices (05).

## Comments

- 2026-11-21: Done. `comparisonPublication()` in `src/domain/leaderboard/projection.ts` picks the latest published run on or before the day seven days earlier (fallback: earliest earlier one); leaderboard and home label movement "this week". `unrankedReason()` and a new `LeaderboardRow.expired` turn `<marker>_evidence_expired` reasons into "HbA1c expired" (marker name only). `lastUpdated()` gives "Updated today at 02:05" in the viewer's time zone on both screens. `expiringSoon()` (`src/domain/dashboard/home.ts`) lists counted markers whose `expiresOn` is within seven days. `baselineChecklist()`/`seasonStarting()` (`src/domain/dashboard/season-start.ts`, loaded by `src/server/services/season-start.ts`, shown by `src/ui/season-start.tsx`) drive the "Season starting" state when no publication exists and the baseline window is open. Category awards say "current holder" until `standingsAreFinal()` (ticket 04); personal best unchanged (worker compares against every earlier published run). No migration.
