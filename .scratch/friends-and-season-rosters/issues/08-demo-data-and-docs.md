# Demo data and docs

Status: resolved
Blocked by: 02, 06, 07

Spec: `../spec.md`: "Further Notes".

Do:
- Demo data: on top of the roster states from 02, add a few friendships, one incoming and one sent open request for the demo sign-in, and a roster notice for a second demo season, so every state can be seen on the phone test.
- Update the implementation summary and any go-live or admin guide that says everyone competes automatically: admins now build each season's roster and wait for acceptances.
- Run the full local check suite (lint, typecheck, unit tests) and record the result here.

## Comments

- 2026-12-08 (fr-08-demo-docs): demo data and docs done. `scripts/synthetic-demo.ts` gains `demoNextSeason` and `demoFriends` (unit tested in `tests/unit/synthetic/demo-data.test.ts`); `scripts/seed-synthetic.ts` now makes five friendships (tester with 02, 03, 04; 02-03; 06-07), an open request from 08 to the tester and one from the tester to 10, and a draft "Synthetic Season 2" with everyone Awaiting Reply, so the tester sees its roster notice. Seed version bumped to v4 so an existing fixture rebuilds. Seed run against a temporary migrated database (created, seeded, checked and dropped): roster states 27 competing / 1 awaiting / 1 declined / 1 left in the live season, 30 awaiting in the draft one, 5 friendships, 2 open requests, no snapshots for 28-30. Docs: go-live admin guide (roster step before Activate, what to tell friends), implementation summary (admin and friend capabilities, Q&A), README seed description.
- Checks: `pnpm typecheck` pass, `pnpm lint` pass, `pnpm test` pass (75 files, 617 passed, 112 skipped DB/simulation).

Resolved on integration branch `friends-rosters` in 9525262; review fixes in d16613d..8d0e3a3. (2026-12-08)
