# One leaderboard table (Health, Improvement, Overall)

Status: done
Blocked by: 01

Spec: `../spec.md`, "Leaderboard".

Today `src/app/leaderboard/page.tsx` renders three separate `<ol>` boards plus a separate "Provisional / Not ranked" list.

Do:
- Build one table: Rank | Participant | Health | Improvement | Overall. Sorted by Overall by default. Clicking the Health or Improvement header re-sorts it and shows that board's rank and movement.
- Keep the movement indicator from `src/domain/leaderboard/projection.ts`, labelled "since last update".
- Unranked participants go at the bottom, greyed out, no rank, with a plain reason. Add a "5/6" chip for Incomplete participants.
- Name links to the peer profile (issue 06; plain text until then).
- Respect privacy presets as the current marker chips do.

## Comments

2026-11-15: Done, not yet seen in a signed-in browser.
- `buildLeaderboardTable(input, orderBy)` in `src/domain/leaderboard/projection.ts` replaces the three-board projection. Each row carries all three scores, the chosen board's rank and movement, coverage for Incomplete participants, and privacy-filtered marker scores. Unranked participants get a plain `unrankedReason()`.
- `/leaderboard` now shows one table. Each column header links to `?by=health` / `?by=improvement`, and the default is Overall. Unranked participants go at the bottom, greyed out. The "Provisional" section has been removed.
- The "Category leaders" panel is left as it was for issue 07.
