# Removal, deletion, export and backups cover rosters and friends

Status: resolved
Blocked by: 01, 05

Spec: `../spec.md`: "Data rights and backups", user story 30.

Do:
- `src/server/services/remove-member.ts` and the deletion execution in `src/server/services/data-rights.ts` delete the participant's friendships and friend requests (both directions). Their roster places stay, covered by the existing alias anonymisation.
- The participant data export (`src/server/services/export-profile.ts`) includes their roster places (season name, state, dates) and their friends' aliases and open requests.
- Add the new tables wherever the backup and restore scripts list tables (`scripts/backup-*.ts`).
- Integration tests next to `tests/integration/membership-removal.test.ts` and `data-rights.test.ts`.

## Comments

Resolved on integration branch `friends-rosters` in b910407; review fixes in d16613d..8d0e3a3. (2026-12-08)
