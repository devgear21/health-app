# Seasons without an endpoint window

Status: ready-for-agent
Blocked by: 02

Spec: `../spec.md` — "Seasons", user story 40.

Do:
- Remove endpoint start/end dates from seasons: DB schema + a Drizzle migration, `src/contracts/seasons.ts`, season lifecycle service, admin season form, exports, seed/simulation scripts and tests that set them.
- Validation keeps the baseline window inside the season. Late entry stays unranked.
- The calculation worker / request-calculation path passes an as-of date (the run's date) to the calculation from 02 instead of an endpoint window.
