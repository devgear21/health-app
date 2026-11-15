# Simulation results are not labelled as not official on the leaderboard or in notices

Status: needs-triage

The glossary says a Simulation's results are never official, and everything that shows them to participants must say so.

- `src/app/leaderboard/page.tsx:30`: the published board shows the group, the season name and "Published <date>". There is no mode and no "not official" label.
- `src/server/notifications/publication.ts:1-3`: the subject and body only say "Season snapshot published/updated/withdrawn". They don't mention that it is a simulation.
- `src/app/dashboard/page.tsx:41` shows "{mode} snapshot published", so the word "simulation" appears. It does not say the results are not official.

Expected: the leaderboard, dashboard and notices all clearly mark Simulation results as not official.
