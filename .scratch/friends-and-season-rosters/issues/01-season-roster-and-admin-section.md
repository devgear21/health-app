# Season roster and the admin roster section

Status: resolved

Spec: `../spec.md`: "Roster", user stories 1–8. ADR: `docs/adr/0005-opt-in-season-rosters.md`.

Do:
- Migration and schema for roster places (season, participant, state `awaiting_reply`/`competing`/`declined`/`left`, added by/at, state changed at), unique per season and participant.
- Pure roster transition function in `src/domain/` (rules in the spec), with unit tests for every allowed transition and refusal.
- Roster service in `src/server/services/`: admin add (selected or everyone not yet on the roster), admin remove, participant accept, decline and leave. Authorisation and audit events follow the existing admin services. Admin routes under `src/app/api/admin/groups/...`; participant routes under a new `src/app/api/seasons/[seasonId]/roster` (or similar).
- Admin season page (`src/app/admin/seasons/season-admin.tsx`): a roster section per season with a checklist of members not on the roster, "Add selected", "Add everyone", and the roster with each state and Remove.

This ticket does not change who is scored; that is 02.

## Comments

Resolved on integration branch `friends-rosters` in 2a412f3; review fixes in d16613d..8d0e3a3. (2026-12-08)
