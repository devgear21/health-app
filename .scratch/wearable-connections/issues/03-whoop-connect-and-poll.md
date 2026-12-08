# WHOOP connect and 6-hourly poll

Status: needs-info
Blocked by: 01

Spec: `../spec.md`: "WHOOP sync", provider table. Guide: `docs/wearable-integration-guide.md` §3.

Waiting on: the owner's WHOOP developer app (client id/secret; see 08). Code can start against WHOOP's documented v2 schema; recorded payloads replace the fixtures once the app exists.

Do:
- `src/server/integrations/whoop/oauth.ts` and routes `whoop/connect` (signed `state`) and `whoop/callback` (code → tokens, encrypted). Scopes `read:recovery read:sleep read:profile read:body_measurement offline`. Env `WHOOP_CLIENT_ID`, `WHOOP_CLIENT_SECRET`, `WHOOP_REDIRECT_URI`.
- `whoop/client.ts`: refresh before each sync and store the rotated refresh token; paginated recovery and sleep fetchers; back off on 429.
- Pure mapper `whoop/map.ts`: scored, non-nap sleeps → sleep measurements (duration = in bed − awake, local onset/wake/offset); recovery RHR → `wearable_daily_values`. Stable `sourceEventId`s; rescores go through the correction path in the shared ingest.
- Worker task: every 6 hours, each active connection one at a time, last 3 days. 30-day pull on first connect and on a Marker Source switch to WHOOP.
- Equivalence tests (INT-09).

## Comments

- 2026-12-08: Code done against WHOOP's documented v2 schema. Connect/callback routes (`/api/integrations/whoop/{connect,callback}`), token refresh with rotation stored before any fetch, paginated sleep/recovery reads with 429 back-off, pure mapper, worker poll (every 6 h, last 3 days; 30 days on first connect, on a Marker Source switch to WHOOP, retried every 15 min until it succeeds). New columns `last_poll_at`, `backfill_requested_at` (migration 0035). Equivalence tests (INT-09) run on hand-written fixtures in `tests/fixtures/whoop/`. Still to do: swap in payloads recorded from the owner's account, then turn `WHOOP_ENABLED` on. Sync failures are only counted for now; ticket 05 records them.
