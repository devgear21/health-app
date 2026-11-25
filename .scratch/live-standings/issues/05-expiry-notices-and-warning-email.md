# Expiry warnings and notices

Status: done
Blocked by: 04

Spec: `../spec.md` — "Notices", the notice part of "Daily update", user stories 23–27, 29, 32.

Do:
- Participant notice storage (per participant, per expiring piece of evidence, kind warning|expired, dismissible) + migration.
- Extend "what's due" to return 7-day warnings and expiry-day notices from marker expiry dates (from 02), each once.
- Daily trigger creates the notices and enqueues one privacy-safe warning email per warning via the existing outbox (no marker name, score or value; asks the participant to sign in). Test the email content.
- Show undismissed notices in the app (home screen) with a dismiss action.

## Comments

- 2026-11-21: Done. Migration `0030` adds `participant_notices` (participant, season, kind `warning|expired`, marker, `expires_on`, unique `deduplication_key`, `dismissed_at`). `whatsDue` takes optional `expiries: DueExpiry[]` and `noticeKeys` and now returns `{ runs, notices }`; a notice's key is `expiry-notice:<participantId>:<marker>:<expiresOn>:<kind>`, so new evidence (a new expiry date) earns a fresh warning. Warning: UK date within 7 days before `expiresOn`. Expired: only once the stored calculation reports `<marker>_evidence_expired`, up to 7 days late. `expiriesFromTrace` (`src/domain/scheduling/expiry-notices.ts`) reads expiry dates from each active season's latest completed run's snapshots. `runDailyUpdateOnce` stores notices and enqueues one `expiry_warning` outbox email per warning (`src/server/notifications/expiry-warning.ts`: no marker, score or value). Home shows undismissed notices (`src/ui/expiry-notices.tsx`, `POST /api/notices/<id>/dismiss`). Erasure and the synthetic reset delete notices. No DB integration test for notices yet.
