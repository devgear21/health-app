# Weekly streak badge

Status: done

Spec: `../spec.md` — "Streaks", user stories 42–45.

Do:
- Streak = consecutive completed Mon–Sun weeks (participant's time zone) with at least one submitted measurement, plus the current week if it already has one; the unfinished week never breaks it.
- Badge via the existing badge logic (`src/domain/engagement/badges.ts`), no points, switchable in the badge policy.
- Show the current streak on the home screen.

## Comments

- 2026-11-19: Added `weeklyStreak()` (Mon-Sun weeks in the participant time zone, current week counts but never breaks) and a no-points `weekly_streak` badge in `src/domain/engagement/badges.ts`; `badgePolicy.weeklyStreak` (default on, old policies read as on) switches it. Calculation worker passes each participant's streak; migration 0027 allows the new badge key; home screen shows the current streak. Tests in `tests/unit/engagement/streak.test.ts`, `badges.test.ts`, `contracts/seasons.test.ts`.
