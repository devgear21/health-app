# Documentation and demo data

Status: done
Blocked by: 04, 05, 06, 07, 08

Spec: `../spec.md` — "Documentation" and "Further Notes".

Do:
- Update `docs/implementation-summary.md`: windows section, missing markers, Brief vs app table ("moved up this month" → done), mock Q&A.
- Rebuild the synthetic demo data so the demo season's baseline window has closed and there are at least seven days of publications (arrows and graphs have something to show), plus a streak and an expiring marker.

## Comments

- 2026-11-21: Done. `docs/implementation-summary.md` updated (rolling windows and expiry, missing markers, daily update and final standings, Brief vs app rows for "moved up this month" and streaks now done, mock Q&A). Demo data: new `scripts/synthetic-demo.ts` (`demoSeason`, `dailyUpdateTimes`, `demoReadings`, `demoTester`) dates the season so its baseline window closed 72 days ago, gives everyone 24 days of daily logging, and leaves the tester's only HbA1c (the baseline test) expiring within the week. `scripts/seed-synthetic.ts` (seed version v3) replays `runDailyUpdateOnce` for the past nine days plus now and lets `runCalculationOnce` complete and auto-publish each run; only measurement `created_at` and the replayed jobs' `available_at` are backdated by SQL. The synthetic population's `endpoint` window and `missing_endpoint` scenario are now `recent`/`missing_recent`. Unit tests in `tests/unit/synthetic/demo-data.test.ts` check the plan with the real `whatsDue`, `calculateParticipant`, `weeklyStreak` and `expiringSoon`. The seed itself has not been run (no database on this PC); it only typechecks.
