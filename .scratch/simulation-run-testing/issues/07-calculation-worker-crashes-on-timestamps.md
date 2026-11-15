# Calculation worker crashes on every run: raw-query timestamps are strings, not Dates

Status: resolved

No calculation run can complete, so no season can be scored or published.

- `src/server/jobs/calculation-worker.ts:121` calls `measurement.captured_at.toISOString()` and `measurement.created_at.toISOString()`.
- These rows come from a raw `db.execute` query. In Drizzle 0.45.2 (`node_modules/drizzle-orm/node-postgres/session.js`), raw queries override the `pg` type parsers so that `timestamptz`, `timestamp`, `date` and `interval` are returned as text. The `MeasurementRow` type (`captured_at: Date; created_at: Date`) is wrong.
- The worker throws `TypeError: measurement.captured_at.toISOString is not a function` on the first measurement. It records `last_error_code = calculation_failed` (the original error is not kept), puts the job back to `pending` and returns `retry_scheduled`. Every retry fails the same way until the job is marked `failed` after 5 attempts.

`RunRow.cutoff_at` is also typed `Date` but arrives as text. It is only passed back to Postgres as a query parameter, so it is harmless today. `src/server/security/rate-limit.ts` already wraps its raw timestamp in `new Date(...)` and is not affected.

## Reproduction

1. Start the database with `docker compose up -d`, then run `pnpm db:migrate`.
2. Run `pnpm test:simulation`.
3. Both database files fail during setup with `calculation did not complete: retry_scheduled` (`tests/simulation/harness.ts:120`).
4. To see the underlying TypeError, call `executeCalculationRun(runId)` directly instead of `runCalculationOnce`.

## Verified fix direction

Convert the timestamps before use, for example `new Date(measurement.captured_at).toISOString()`, and type the raw columns as `Date | string`. With this applied temporarily (then reverted), the simulation suite ran: 25 of 26 checks passed, and the one failure is #06. See `docs/simulation-test-report.md`.

## Impact

- Critical: the app can't produce any board.
- This wasn't caught because CI never runs the database tests (#03).
- Consider also keeping the original error message (or a safe summary) in the job record, because `calculation_failed` alone hid the cause.

Found by Simulation run testing on 12 November 2026.

## Answer

Fixed on 12 November 2026 as described under "Verified fix direction": `calculation-worker.ts` converts `captured_at` and `created_at` with a `toIso` helper, and the raw timestamp columns (including `cutoff_at`) are typed `Date | string`. Rerunning `pnpm test:simulation` against the fixed code gives 25 of 26 passing, and the one failure is #06. Keeping the original error in the job record (see Impact) is not done yet.
