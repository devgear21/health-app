# Consent pause, resume and disconnect

Status: resolved
Blocked by: 01

Spec: `../spec.md`: "Consent". Guide: `docs/retention-erasure-runbook.md` for erasure.

Do:
- While health-processing consent is withdrawn, syncing pauses for every connection and nothing is stored (WHOOP polls skip; Apple ingest returns a clear refusal). On re-grant, sync resumes with a 30-day pull.
- Disconnect: revoke the WHOOP token at WHOOP where possible and clear stored tokens; invalidate the Apple ingest token hash. Existing measurements stay. Marker Sources pointing at the connection are cleared.
- Account deletion, data export and backups include or erase connection and daily-value rows consistently with the retention runbook.

## Comments

- 2026-12-08: Done. Pause: the shared ingest already refuses with status `paused` while health-data consent is not granted (WHOOP polls spend no API calls). Resume: `recordOwnConsent` asks every live WHOOP connection for a 30-day pull when consent goes from not granted to granted; the Devices card says sync is paused and what happens on re-grant (Apple: run "Export now" for 30 days). Disconnect: tokens/hash cleared and Marker Sources removed in one transaction, then the grant is revoked at WHOOP (`DELETE /developer/v2/user/access`, best effort; refreshes first if the access token has expired). Erasure revokes each live grant and deletes connections, Marker Sources and daily values, with counts and per-connection revocation outcome in the summary; the export includes connections (no tokens or hash), Marker Sources and daily values. Backups are a full `pg_dump`, so they hold the rows with sealed tokens only; the runbook says so. Apple's ingest route (02) must answer the `paused` status with a clear refusal.
