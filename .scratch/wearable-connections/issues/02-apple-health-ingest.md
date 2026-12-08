# Apple Health ingest via Health Auto Export

Status: needs-info
Blocked by: 01

Spec: `../spec.md`: "Apple ingest", provider table. Guide: `docs/wearable-integration-guide.md` §4.

Waiting on: the owner capturing one real 30-day Health Auto Export JSON export (VO₂ max, resting heart rate, sleep analysis unsummarised, body fat, body weight). Store it as a fixture with personal values kept or replaced as the owner prefers.

Do:
- Connect flow on the Apple card: generate an ingest token (show once, store hash, Regenerate), show the URL and Health Auto Export setup steps, and the body-fat condition setting (default "other time"). "Export now for the last 30 days" prompt on first connect and on a Marker Source switch to Apple.
- `src/app/api/integrations/apple/ingest/route.ts`: bearer token → connection → parse → shared ingest. Accept a plain documented JSON shape too, for a future iOS Shortcut.
- Pure mapper `src/server/integrations/apple/map.ts`: VO₂ max per sample; daily RHR into `wearable_daily_values`; one sleep measurement per night (onset = first asleep sample, wake = last, duration = core + deep + REM); body fat and body weight with the scale's source name. Device "Apple Watch" for watch data; raw source names kept in the payload. Stable `sourceEventId`s.
- Equivalence tests (INT-09): the recorded payload scores the same as the same values typed in manually.

## Comments

- 2026-12-08 (from 06): `ingestSyncedMeasurements` answers `{ status: "paused" }` while health-data consent is withdrawn. The ingest route must turn that into a clear refusal (for example 409 `{ "error": "consent_withdrawn" }`) so Health Auto Export shows a failure rather than a silent success. Disconnect already clears `apple_ingest_token_hash`, so the old token stops matching.
