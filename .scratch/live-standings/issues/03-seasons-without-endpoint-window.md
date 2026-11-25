# Seasons without an endpoint window

Status: done
Blocked by: 02

Spec: `../spec.md` — "Seasons", user story 40.

Do:
- Remove endpoint start/end dates from seasons: DB schema + a Drizzle migration, `src/contracts/seasons.ts`, season lifecycle service, admin season form, exports, seed/simulation scripts and tests that set them.
- Validation keeps the baseline window inside the season. Late entry stays unranked.
- The calculation worker / request-calculation path passes an as-of date (the run's date) to the calculation from 02 instead of an endpoint window.

## Comments

- 2026-11-21: Done. Seasons have start, end and a baseline window only; migration `0028_seasons_without_endpoint_window` drops `endpoint_starts_on`/`endpoint_ends_on` and the `season_windows` check now requires the baseline window inside the season and closing before `ends_on` (`seasonWindowsValid` in `src/contracts/seasons.ts`, used by `createSeason`). A run's as-of date comes from `calculationAsOf({ cutoffAt, seasonEndsOn })` (`src/domain/calculation/as-of.ts`): the cutoff's UTC day, capped at the season's last day. `requestSeasonCalculation` stores it as `asOf` in the run's input manifest (so it is part of the input hash); the worker reads `input_manifest->>'asOf'`, falling back to the same function for older runs. Operations' evidence issues now call a marker "stale" when its reason is `*_evidence_expired`. The synthetic seed/simulation data still name their recent-readings window `endpoint`; ticket 09 rebuilds the demo data.
