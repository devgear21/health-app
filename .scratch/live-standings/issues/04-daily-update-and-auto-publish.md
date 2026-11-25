# Daily update: "what's due" and auto-publish

Status: done
Blocked by: 03

Spec: `../spec.md` — "Daily update", user stories 13, 18, 19, 22, 41, and the "what's due" bullet under "Testing Decisions".

Do:
- New pure "what's due" function returning the calculation runs to queue: one per active season per day at 02:00 UK time, only after the baseline window has closed, plus a final run on the season's last day; nothing already queued/done. Tested with fixed times.
- Thin daily trigger in the background worker (`src/server/jobs/worker.ts`) that calls it and acts via the existing calculation queue; idempotent via deduplication keys.
- Scheduled runs auto-publish on completion without the "results published" email; only the final standings send it. Ending the season after the last-day publication marks it final. Manual queue/publish/unpublish stay.
- Category awards: current holder during the season, final on the last-day publication.

Not here: expiry notices (05), but shape the function so 05 can add notices to its output.

## Comments

- 2026-11-21: Done. `whatsDue({ now, seasons })` in `src/domain/scheduling/whats-due.ts` returns `{ runs: DueRun[] }` (add notices as a new field). Each `DueSeason` carries `queuedRunKeys`; a run's key `scheduled-calculation:<seasonId>:<daily|final>:<dueOn>` is also its calculation run's idempotency key. Daily runs are cut off at 02:00 Europe/London from the day after the baseline window closes through the last day; the final run is cut off at 02:00 the morning after the last day (as-of = last day). Missed days are not backfilled; a missed final run is still queued later. `runDailyUpdateOnce` (`src/server/jobs/daily-update.ts`) runs every minute from `worker.ts` and calls `queueScheduledCalculation`, which records `schedule: { kind, dueOn }` in the input manifest. On completion the calculation worker calls `publishScheduledRun`, publishing as service `daily-update` (migration `0029`: `publications.published_by` nullable plus `published_by_service`, exactly one set). `publicationEmail` (`src/domain/scheduling/standings.ts`): daily sends nothing, final sends the "published" email, manual unchanged. `standingsAreFinal` (season ended and publication as-of the last day) drives the "Final" vs "Current holders" award labels on the leaderboard and home. DB integration test `tests/integration/daily-update.test.ts` needs `RUN_DB_TESTS=1`; it has not been run on this PC.
