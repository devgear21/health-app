# Roster notice with Accept and Decline on the dashboard

Status: resolved
Blocked by: 01

Spec: `../spec.md`: "Notices", user stories 9, 10 and 15.

Do:
- A participant with an Awaiting Reply roster place sees a dashboard notice naming the season and its current dates (and "simulation" when it is one), with Accept and Decline calling the roster service from 01.
- Prefer deriving the notice from open roster places over storing it in `participant_notices`, so it disappears by itself when the participant answers or an admin removes them. If you store it instead, generalise the table (nullable marker and expiry date, new kind) and clear it on every roster change.
- No email.
- Fit the notice into the existing notice area (`src/ui/expiry-notices.tsx`, `src/server/services/notices.ts`) so roster and expiry notices sit together.

## Comments

Resolved on integration branch `friends-rosters` in e4b8d28; review fixes in d16613d..8d0e3a3. (2026-12-08)
