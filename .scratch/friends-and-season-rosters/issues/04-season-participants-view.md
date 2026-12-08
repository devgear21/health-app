# Season Participants view

Status: resolved
Blocked by: 01

Spec: `../spec.md`: "Season Participants view", user stories 11, 13, 16–20.

Do:
- New page `/seasons/[seasonId]/participants`, open to any active participant of the competition. Draft seasons are visible to admins only.
- Rows: photo, alias and roster state for everyone on the roster, Declined and Left included. No scores. Order: Competing, Awaiting Reply, Declined, Left, then alias.
- The viewer's own row: Accept when Awaiting Reply or Declined; Leave season when Competing, with a confirmation step.
- Season picker: active seasons first, then past seasons newest first, with simulation seasons labelled.
- Links: "See everyone in this season" on the leaderboard page, and on the dashboard season card.
- Build the row model as a pure projection (ordering plus own-row action), with unit tests. Leave a slot in each row for the friend action that 05 fills in.

## Comments

Resolved on integration branch `friends-rosters` in ec7def3; review fixes in d16613d..8d0e3a3. (2026-12-08)
