# Synthetic seed publishes made-up snapshots that the engine cannot reproduce

Status: done

`scripts/seed-synthetic.ts:56-58` inserts 30 score snapshots using formulas (`health = 94 - n`, `improvement = 88 - 1.2n`, `overall = 92 - 1.1n`, rank `n`). It also inserts a `completed` calculation run with an empty manifest. The seed creates only one measurement (participant #1, VO₂ max), so recalculating the season cannot reproduce the published board.

Impact: the "populated simulation" used for local dev and demos is not evidence that the engine works. Anyone checking the dev board against the scoring rules will see numbers the rules cannot produce.

Expected: seeded snapshots come from a real calculation run over seeded evidence. Otherwise they should be clearly marked as placeholder data.

## Comments

2026-11-15: Fixed. `scripts/seed-synthetic.ts` now:
- creates 30 participants with user accounts
- enters their readings through `submitOwnMeasurement`, with the population moved to `scripts/synthetic-population.ts` and shared with the simulation tests
- reviews flagged readings, attaches lab reports to the tester's HbA1c readings
- freezes a configuration, runs the season through `requestSeasonCalculation` and the calculation worker, and publishes the run

The season is dated relative to today. It skips when the fixture exists (`SYNTHETIC_RESEED=1` rebuilds it). The reset lives in `scripts/synthetic-fixture.ts` and also removes the synthetic friends' accounts, outbox rows and jobs.
