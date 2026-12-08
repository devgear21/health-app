# Wearable connections: WHOOP and Apple Watch

Status: needs-triage

Vocabulary follows `GLOSSARY.md` (Device Connection, Synced Measurement, Marker Source, Measurement, Correction, Provenance, Verified, Comparable, Consent). The core decisions are in `docs/adr/0006-wearable-device-connections.md`. Vendor and API background is in `docs/wearable-integration-guide.md`.

## Problem Statement

Every measurement is typed in by hand or imported by an admin from a CSV file. Friends who wear a WHOOP or an Apple Watch already have resting heart rate, sleep and (on Apple) VO₂ max recorded every day, and copying those numbers in is tedious and error-prone. Sleep in particular needs 10+ nights in 14 days, which almost nobody will type.

## Solution

A participant can connect WHOOP and/or Apple Health from a **Devices** section in the "You" tab. Markers a connected device can supply arrive automatically as **Synced Measurements**. Markers it cannot supply (waist-to-height, HbA1c, and body fat without a smart scale) stay manual. Manual entry remains possible for every marker.

### What each provider supplies

| Marker | WHOOP | Apple Health | Method recorded | Device recorded |
|---|---|---|---|---|
| VO₂ max | — | yes | Wearable estimate | Apple Watch |
| Resting heart rate | yes | yes | Wearable 30-day average (computed by us) | WHOOP / Apple Watch |
| Sleep | yes | yes | Wearable | WHOOP / Apple Watch |
| Body fat | — | if a scale writes it | BIA / smart scale | scale's source name |
| Body weight | — | if a scale writes it | Scale | scale's source name |
| Waist-to-height, HbA1c | — | — | manual only | — |

### Rules

- **Marker Source.** Each participant picks one Device Connection per marker. Defaults when both are connected: WHOOP for resting heart rate and sleep; Apple for VO₂ max, body fat and body weight. With one connection, it supplies every marker it can. Synced measurements from a connection that is not the Marker Source are dropped, never stored. Switching is allowed at any time with a warning that the marker's baseline restarts, and the new source's last 30 days are pulled.
- **Manual entry.** Always allowed. For a marker with a Marker Source, the manual form pre-fills method and device to match, and warns only if the participant changes them to something non-comparable.
- **One intake path.** Synced measurements go through the same normalisation, large-change flags, review-by-exception and consent check as manual entry. `createdByService` is set instead of `createdBy`. Time zone is the participant's profile time zone.
- **Provenance.** WHOOP: `verified_import`. Apple: `self_reported`.
- **Device names.** Apple Watch measurements store "Apple Watch" whatever the model or phone name; raw source names are kept in the stored payload.
- **Idempotency.** Each provider record has a stable `sourceEventId`. A replay is a no-op. A rescore (same id, different value) becomes a Correction of the latest measurement in that record's chain.
- **Resting heart rate.** Daily per-night values are stored as raw (non-scored) daily values. Once a day, if at least 20 of the last 30 nights exist, one "Wearable 30-day average" measurement is submitted, skipped when unchanged from the previous one.
- **Backfill.** First connect and Marker Source switches pull 30 days (automatic for WHOOP; Apple asks the participant to run "Export now" for the last 30 days).
- **WHOOP sync.** Poll each connection every 6 hours for the last 3 days; webhooks later as an optimisation. Tokens encrypted with AES-GCM using `WEARABLE_TOKEN_KEY`; refresh tokens rotate and are stored every time.
- **Apple ingest.** Health Auto Export (Premium) posts JSON with a per-participant bearer token. Only a hash of the token is stored; the token is shown once and can be regenerated. Body fat uses the condition the participant sets once on the Apple card (default "other time").
- **Consent.** If health-processing consent is withdrawn, syncing pauses (nothing is stored); on re-grant it resumes with a 30-day pull. Disconnect is separate: it revokes the WHOOP token or invalidates the Apple token and keeps existing measurements.
- **Sync health.** Failed sync, expired/revoked token and "no data for 3 days" show on the participant's Devices card (with Reconnect) and in the admin operations view. No email.
- **Activation.** Each provider is behind an env switch (`WHOOP_ENABLED`, `APPLE_INGEST_ENABLED`); its card only appears when on. Each mapper passes equivalence tests (INT-09) before the switch is turned on in production.
- **Server-side method check.** The integration path validates method and device per marker; manual entry is unchanged.
- **Separation.** Provider code lives in an adapter layer; scoring never knows about WHOOP or Apple (NFR-08).

## Out of scope

Aggregators, a native iOS app, the free iOS Shortcut (the ingest endpoint should accept a plain JSON shape so it can be added later), Garmin/Fitbit/Oura, emails about sync problems.

## Hosting

Production is the Oracle VM behind Caddy, not Render. WHOOP redirect and webhook URLs use the VM's Caddy domain; WHOOP secrets and `WEARABLE_TOKEN_KEY` live in the VM env.

## Tickets

See `issues/`. 02 waits for a real Health Auto Export payload captured by the owner; 03 waits for the owner's WHOOP developer app (code can start against WHOOP's documented v2 schema).
