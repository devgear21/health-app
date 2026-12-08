# Only competing participants are scored and shown

Status: resolved
Blocked by: 01

Spec: `../spec.md`: "Who competes", user stories 12 and 14.

Do:
- Replace "all active participants in the group" with "the season's competing roster members (still active, with an active membership)" in the calculation worker's participant query (`src/server/jobs/calculation-worker.ts`), the daily update's runs and expiry notices (`src/server/jobs/daily-update.ts`), publication counts and results-email recipients (`src/server/services/publications.ts`), category awards (`src/server/services/category-awards.ts`), the leaderboard page and the dashboard standings. Grep `participation_status` / `participationStatus` for any others.
- A participant who isn't competing is absent from the boards, not unranked.
- Dashboard: when the viewer isn't competing in the current season, show "You're not competing in <season>" in place of the standings card. Measurement entry is unchanged.
- Tests: a fixture with competing, awaiting, declined and left participants yields snapshots, awards, counts and recipients only for the competing ones.
- Demo data (`scripts/seed-synthetic.ts`): put the demo participants on the demo season's roster as Competing, plus one each Awaiting Reply, Declined and Left.

## Comments

Resolved on integration branch `friends-rosters` in e1c1029; review fixes in d16613d..8d0e3a3. (2026-12-08)
