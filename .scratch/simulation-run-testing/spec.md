# Simulation run testing

Status: ready-for-agent

## Goal

Show, as fast as possible, that a Simulation season produces correct, explainable results end to end, and show how the draft policy levers move the boards. Audience: engineers (failures) and policy owners (comparison tables).

## Scope

1. **End-to-end Simulation run (a).** Drive the real services against PostgreSQL: draft scoring configuration → freeze → create and activate a season → submit baseline and endpoint measurements → review → request calculation → run the calculation worker → publish. Assert boards, snapshots and unranked reasons. Re-running the same frozen inputs must give identical snapshots.
2. **Scenario generator and invariants (c).** A seeded, deterministic generator that builds its own synthetic group (separate from `scripts/seed-synthetic.ts`) through the services, not raw SQL. Required scenarios:
   - late joiner
   - outside-scope age/sex context
   - correction mid-season
   - disputed measurement
   - missing endpoint evidence (provisional, unranked)
   - exact ties across boards
   - maintenance-credit qualifier vs high-baseline-only
   - sleep shift-work case
   - consent withdrawn mid-season
   - publication replaced, then withdrawn

   Invariants:
   - improvement score ≥ 0
   - active weights sum to 100%
   - equal unrounded scores get equal ranks
   - provisional evidence never scored as zero
   - no target inferred for outside-scope contexts
   - corrections supersede without deleting
   - same frozen inputs → same manifest hash and snapshots

   Oracle: legacy workbook fixtures for a few hand-picked cases.
3. **Policy comparison (b).** Run one population through one simulation per lever, varying one lever at a time from the draft baseline (`docs/policy-register.md`):
   - maintenance credit 0/25/50
   - six vs five markers
   - protected-gap vs capped progress
   - sleep duration-only vs with consistency

   Output: tables of board movement.

## Out of scope

- Fault/concurrency testing of the calculation worker (retries, lease expiry, crash mid-run, concurrent runs). Report it as an uncovered risk.
- Fixing defects. Log them under `issues/` as `needs-triage`.

## Order

1. Generator.
2. One checked end-to-end run (first demonstrable result).
3. Invariants.
4. Comparison report.

## Deliverables

- Re-runnable suite under `tests/simulation/` with a pnpm script.
- Report in `docs/` covering coverage, failures and comparison tables.

## Environment

- Docker Desktop running.
- `docker compose up -d` (Postgres 18 + Mailpit).
- Export `MIGRATION_DATABASE_URL`, `DATABASE_URL` and the app env with `APP_DATA_MODE=synthetic`, plus `RUN_DB_TESTS=1`.
- `pnpm db:migrate`.
- There is no `.env` loader, so variables must be in the shell.
