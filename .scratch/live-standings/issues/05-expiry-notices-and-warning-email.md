# Expiry warnings and notices

Status: ready-for-agent
Blocked by: 04

Spec: `../spec.md` — "Notices", the notice part of "Daily update", user stories 23–27, 29, 32.

Do:
- Participant notice storage (per participant, per expiring piece of evidence, kind warning|expired, dismissible) + migration.
- Extend "what's due" to return 7-day warnings and expiry-day notices from marker expiry dates (from 02), each once.
- Daily trigger creates the notices and enqueues one privacy-safe warning email per warning via the existing outbox (no marker name, score or value; asks the participant to sign in). Test the email content.
- Show undismissed notices in the app (home screen) with a dismiss action.
