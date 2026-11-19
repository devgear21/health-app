# Weekly streak badge

Status: ready-for-agent

Spec: `../spec.md` — "Streaks", user stories 42–45.

Do:
- Streak = consecutive completed Mon–Sun weeks (participant's time zone) with at least one submitted measurement, plus the current week if it already has one; the unfinished week never breaks it.
- Badge via the existing badge logic (`src/domain/engagement/badges.ts`), no points, switchable in the badge policy.
- Show the current streak on the home screen.
