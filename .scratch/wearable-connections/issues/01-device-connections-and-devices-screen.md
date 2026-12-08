# Device Connections, the Devices screen and Marker Source

Status: resolved

Spec: `../spec.md`: "Rules" (Marker Source, Manual entry, Activation, Server-side method check, Separation). ADR: `docs/adr/0006-wearable-device-connections.md`.

Do:
- Migration and schema: `device_connections` (participant, provider `whoop` | `apple_hae`, external user id, encrypted access/refresh token columns, expires at, scopes, Apple ingest token hash, body-fat condition, connected/revoked/last synced at), `marker_sources` (participant, marker, connection), and `wearable_daily_values` (raw per-night RHR, not scored evidence).
- AES-GCM helper for token columns keyed by `WEARABLE_TOKEN_KEY`; add `WEARABLE_TOKEN_KEY`, `WHOOP_ENABLED`, `APPLE_INGEST_ENABLED` to the zod env schema and `.env.example`.
- Pure Marker Source function in `src/domain/` (defaults by provider, which markers each provider can supply, switch rules) with unit tests.
- Shared integration intake in `src/server/integrations/ingest.ts`: takes provider-neutral measurements, enforces Marker Source (drops others), validates method and device per marker, sets `createdByService`, provenance per provider, participant time zone, and turns a rescore conflict into a Correction of the latest measurement in the chain. Reuses the manual intake's normalisation, large-change flags and consent check.
- Devices section in the "You" tab (`src/app/profile/settings/`): one card per enabled provider (status, last synced, markers it supplies), Disconnect, and a per-marker source picker with the "baseline restarts" warning on switch.
- Manual measurement form pre-fills method and device from the Marker Source and warns only on a non-comparable change.

Provider-specific connect flows are 02 and 03.

## Comments

- 2026-12-08: Implemented on `friends-rosters` in f97cf62, review fixes in 25787b3. Notes for later tickets:
  - 02/03: adapters must send the device already normalised ("WHOOP", plain "Apple Watch"); anything else is `method_rejected`. Keep the raw name in `sourcePayload`.
  - 02/03: switching a Marker Source has no backfill hook yet; the WHOOP 30-day pull on switch belongs to 03. Apple shows the "Export now" instruction after a switch.
  - 03: connecting WHOOP after Apple moves resting heart rate and sleep to WHOOP by default (spec default), which restarts their baselines; the connect flow should warn, or save Apple as an explicit choice.
  - 05: `lastSyncedAt` is set on every allowed ingest call, including all-replay batches; "no data for 3 days" should look at stored measurements, not `lastSyncedAt`.
  - 06: disconnect already clears tokens and the Apple token hash and deletes the connection's Marker Source rows; revoking at WHOOP is still 06's.
