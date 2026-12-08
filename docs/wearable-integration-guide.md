# Wearable integration guide: WHOOP and Apple Watch

How to pull marker readings in automatically from WHOOP and Apple Watch, which APIs that needs, and the least-hassle route for a small private group.

> Status: planning guide. Nothing here is built yet. The agreed decisions are in `docs/adr/0006-wearable-device-connections.md` and the build plan is in `.scratch/wearable-connections/` (spec and tickets); where this guide and those differ, they win. Requirements INT-05, INT-06 and INT-09 in `docs/requirements-matrix.md` still apply; OD-12 is settled: both providers, Apple first. Vendor details were checked in December 2026. Check the vendor docs again before building, because these APIs change.

---

## 1. Recommendation

| | Route | Cost | Effort |
|---|---|---|---|
| **WHOOP** | **Use WHOOP's own Developer API directly** (OAuth 2.0 + webhooks) | Free | About 2–3 days |
| **Apple Watch** | **Use the "Health Auto Export" iOS app to POST JSON to our endpoint**, or a shared iOS Shortcut (free) | About £3–£5 a month per iPhone for the app's Premium tier; Shortcut is free | About 1–2 days |
| Third-party aggregators (Terra, Junction/Vital, ROOK, Spike) | One API for every device | **About $300–$450 a month minimum** | Lowest code, highest cost |

**Use the two direct routes and skip the aggregators.** For a friends-only group, $4–5k a year to save about 3 days of work is poor value. Aggregators only make sense if you later add Garmin, Fitbit, Oura, Polar and others all at once.

Apple has **no web or cloud API** for HealthKit. Data can only leave an iPhone through an app running on that phone. You can write your own iOS app, use an aggregator's SDK, or use an existing export app. The export app is the least work, because nobody has to build, sign or distribute an iOS app.

---

## 2. What each device can give us, by marker

| Marker (weight) | WHOOP API | Apple Health (via phone) | App method to record it as |
|---|---|---|---|
| **VO₂ max** (25%) | ❌ Not in the public API (WHOOP shows it in its own app only; check again before building) | ✅ `VO2Max` ("Cardio Fitness"), recorded after outdoor walks and runs | `Wearable estimate`. Needs **3 readings from the same device within 14 days**; the middle one counts |
| **Resting heart rate** (15%) | ✅ `recovery.score.resting_heart_rate`, one per night | ✅ `restingHeartRate`, one per day | `Wearable 30-day average`. **We work out the 30-day mean ourselves** and send one reading |
| **Sleep** (10%) | ✅ `/activity/sleep`: start, end, time-zone offset, stage totals | ✅ `sleepAnalysis` stages (core, deep, REM, awake) | `Wearable`. One reading per night with duration, onset, wake and offset. **Needs 10+ nights in 14 days** |
| **Body fat** (15%) | ❌ | ⚠️ Only if a smart scale writes `bodyFatPercentage` to Apple Health | `BIA / smart scale`, with the scale model as the device |
| **Waist-to-height** (20%) | ❌ (height only) | ⚠️ `waistCircumference` exists, but only if someone types it in | Keep manual (needs the tape-measure protocol) |
| **HbA1c** (15%) | ❌ | ❌ | Keep manual (lab or home kit plus context questions) |

**What automation gets you:** up to **50% of the score weight for Apple users** (VO₂ max, resting heart rate, sleep, plus body fat with a linked scale). For **WHOOP-only users it is 25%** (resting heart rate and sleep). Manual entry stays for everything else, and the brief requires it to stay possible anyway (INT-01).

> Many WHOOP users also have an iPhone. WHOOP can write to Apple Health, but it does **not** write VO₂ max. If a friend has both, decide which source "owns" each marker, so we never mix devices. Mixed devices break comparability (SCR-13).

---

## 3. WHOOP: direct API

### 3.1 One-off setup (owner)

1. Sign in at **developer.whoop.com** with a WHOOP account and create an app in the Developer Dashboard.
2. Set the **redirect URL** to `https://<your-caddy-domain>/api/integrations/whoop/callback` (the Oracle VM's Caddy domain). Add `http://localhost:3000/...` as well for development.
3. Set the **webhook URL** to `https://<your-caddy-domain>/api/integrations/whoop/webhook` and choose **v2** webhooks.
4. Request these scopes: `read:recovery read:sleep read:profile read:body_measurement offline`. Without `offline` you get no refresh token.
5. Add `WHOOP_CLIENT_ID`, `WHOOP_CLIENT_SECRET`, `WHOOP_REDIRECT_URI`, `WEARABLE_TOKEN_KEY` and `WHOOP_ENABLED` to the Oracle VM's env.
6. New apps may have a member cap or need review before wider use. Check the dashboard. A friends group should fit inside the development limits.

### 3.2 APIs used

| Purpose | Call |
|---|---|
| Authorise | `GET https://api.prod.whoop.com/oauth/oauth2/auth?response_type=code&client_id=…&redirect_uri=…&scope=…&state=<csrf>` |
| Token exchange or refresh | `POST https://api.prod.whoop.com/oauth/oauth2/token` (`grant_type=authorization_code` or `refresh_token`) |
| Who is this | `GET /developer/v2/user/profile/basic` |
| Resting heart rate | `GET /developer/v2/recovery?start=…&end=…` (paginated with `nextToken`) |
| Sleep | `GET /developer/v2/activity/sleep?start=…&end=…` (skip `nap: true`, use only `score_state: "SCORED"`) |
| Height (optional cross-check) | `GET /developer/v2/user/measurement/body` |

Base URL: `https://api.prod.whoop.com`. Access tokens are short-lived, so refresh them before every sync. Refresh tokens rotate, so **store the new one every time**.

### 3.3 Webhooks

- Events: `recovery.updated`, `sleep.updated`, `workout.updated` and their `.deleted` variants. Cycles have no webhooks.
- The payload is only `{ user_id, id, type, trace_id }`. **You must call the API to fetch the record.** For recovery, `id` is the **sleep UUID**.
- Verify every request: base64(HMAC-SHA256(`X-WHOOP-Signature-Timestamp` + raw body, client secret)) must equal `X-WHOOP-Signature`. Reject requests with old timestamps.
- Webhooks sometimes don't arrive. **Poll the last 3 days for every connection every 6 hours** from the worker; this poll ships first and webhooks are added later as an optimisation. Idempotency makes the overlap harmless.

### 3.4 Mapping to our measurement contract

```ts
// Sleep: one per scored, non-nap sleep
{
  marker: "sleep",
  duration: totalInBed - totalAwake,        // from score.stage_summary, ms -> minutes
  unit: "minutes",
  sleepDate: localDate(end, timezone_offset),
  onsetMinute: localMinuteOfDay(start, timezone_offset),
  wakeMinute:  localMinuteOfDay(end, timezone_offset),
  timezoneOffsetMinutes: parseOffset(timezone_offset),
}
method: "Wearable", deviceModel: "WHOOP", sourceEventId: `whoop:sleep:${sleep.id}`

// Resting heart rate: computed by us, at most one per day
// mean of recovery.score.resting_heart_rate over the last 30 days (require e.g. >= 20 nights)
{ marker: "resting_heart_rate", value: mean30, unit: "bpm" }
method: "Wearable 30-day average", deviceModel: "WHOOP",
sourceEventId: `whoop:rhr30:${userId}:${localDate}`
```

`sourceEventId` must be **stable** so replays are no-ops (DAT-05). If WHOOP later rescores a sleep, the same ID with a different value would be rejected as a conflict. Instead the sync writes a **correction** of the latest measurement in that record's chain.

---

## 4. Apple Watch: phone pushes to us

### 4.1 Option A (recommended): Health Auto Export app

1. Each friend installs **Health Auto Export – JSON+CSV** (iOS 17+) and buys the tier that includes **REST API automations** (Premium at the time of writing).
2. In our app, the friend opens **Profile → Connect Apple Watch** and is shown a **personal ingest URL plus a secret token**. Show them once and store only a hash.
3. In Health Auto Export: *Automations → New → REST API*:
   - URL: `https://<domain>/api/integrations/apple/ingest`
   - Header: `Authorization: Bearer <token>`
   - Format: JSON. Data type: Health Metrics.
   - Metrics: **VO2 Max, Resting Heart Rate, Sleep Analysis, Body Fat Percentage, Weight & Body Mass**
   - Period: since last sync, aggregated **by day**, sleep **not** summarised (we need onset and wake times)
   - Schedule: daily
4. Test it once with "Export now" and check the import in the operations view.

The payload shape is documented on the developer's GitHub wiki (`Lybron/health-auto-export`, "API Export – JSON Format"): `data.metrics[]`, each with `name`, `units` and `data[]` entries. **Capture one real payload from your own phone first** and write the parser against that, not against the docs.

### 4.2 Option B (free): shared iOS Shortcut

Build one Shortcut: *Find Health Samples* (VO₂ max, resting heart rate, sleep, body fat; last 2 days) → build a dictionary → *Get Contents of URL* (POST JSON with the bearer token). Share it as an iCloud link and set it up as a **daily Personal Automation** with "Run immediately".

It is free, but more fragile: sleep stages come out as many separate samples you have to stitch together, and every friend has to set up the automation by hand. Use it if paying for the app is a blocker.

### 4.3 Option C (later): native iOS app with HealthKit

This is the "proper" route: background delivery, no third-party app, and better trust. It needs a Mac, an Apple Developer account (£79/year), the HealthKit entitlement, TestFlight for distribution and App Review for HealthKit privacy. It is **too much for v1**. Revisit it only if the group grows.

### 4.4 Mapping

| Apple metric | Our reading | Notes |
|---|---|---|
| `vo2_max` (ml/kg/min) | `vo2_max`, method `Wearable estimate`, device from the sample source (e.g. "Apple Watch Series 9") | One reading per sample. `sourceEventId = apple:vo2:<user>:<sample date-time>` |
| `resting_heart_rate` (bpm, daily) | Store the daily values, then **compute the 30-day mean** and submit, as for WHOOP | Same `rhr30` ID pattern |
| `sleep_analysis` | One `sleep` reading per night: onset = first asleep sample, wake = last; duration = core + deep + REM (exclude awake and in-bed) | Watch sleep tracking must be on. Ignore iPhone-only "in bed" data |
| `body_fat_percentage` | `body_fat`, method `BIA / smart scale`, device = scale's source name | The participant sets the condition once on the Apple card (default "other time") |
| `weight_body_mass` | `body_weight`, method `Scale`, device = scale's source name | Only when a scale writes it |

**Device name matters.** Our comparability rules compare `deviceModel` exactly. Every Apple Watch source is stored as plain **"Apple Watch"** whatever the model or phone name, so a rename or a watch upgrade doesn't break someone's baseline. The raw source name stays in the stored payload.

---

## 5. What to build in this repo

Keep provider code in an adapter layer. The scoring engine must not know about WHOOP or Apple (NFR-08).

```
src/server/integrations/
  whoop/oauth.ts         # authorise URL, code->token, refresh
  whoop/client.ts        # typed fetchers for recovery, sleep, profile
  whoop/map.ts           # WHOOP record -> SubmitMeasurementInput   (pure, unit-tested)
  apple/map.ts           # Health Auto Export JSON -> SubmitMeasurementInput (pure)
  rhr-rolling.ts         # daily RHR values -> 30-day mean reading  (pure)
  ingest.ts              # calls the same intake service as manual entry / CSV import
src/app/api/integrations/
  whoop/connect/route.ts     # redirect with signed state
  whoop/callback/route.ts    # exchange code, store tokens
  whoop/webhook/route.ts     # verify HMAC, enqueue fetch
  apple/ingest/route.ts      # bearer token -> parse -> ingest
```

**Database (one new migration):**

- `wearable_connections`: `user_id`, `provider` (`whoop` | `apple_hae`), `external_user_id`, `access_token_enc`, `refresh_token_enc`, `expires_at`, `scopes`, `connected_at`, `revoked_at`, `last_synced_at`. Encrypt tokens with a key from env; never log them.
- `wearable_daily_values`: raw daily resting heart rate per user and provider, so we can compute the 30-day mean. This is not scored evidence.
- Apple ingest tokens: store a hash only, and let users rotate them.

**Rules to keep:**

- **Consent:** only ingest while health-processing consent is active. On disconnect or withdrawal, revoke tokens and stop syncing. Keep existing evidence (it is append-only) and follow `docs/retention-erasure-runbook.md` for erasure.
- **Provenance:** WHOOP data is `verified_import`; Apple data is `self_reported` because it is pushed from the participant's own phone (ADR 0006). Provenance only drives the Verified badge.
- **Marker Source:** each participant picks one connection per marker; synced measurements from any other connection are dropped (ADR 0006).
- **Idempotency:** stable `sourceEventId` per provider record (see above). The existing structured-import dedupe handles replays.
- **Equivalence tests (INT-09):** for each mapper, feed recorded real payloads in and check that the resulting score equals the score from the same values typed in manually.
- **Rate limits:** sync each user one at a time in the daily job and back off on 429 responses.
- **Ops visibility:** surface failed syncs, expired or revoked tokens and "no data for 3 days" in the existing operations dashboard (ADM-07).

---

## 6. Suggested order of work

1. **Ask the group which devices they wear** (OD-12). If nobody wears WHOOP, skip it.
2. Apple via Health Auto Export: capture a real payload → write the mapper with tests → add the ingest route → add the connect screen. This covers the most score weight for the least work.
3. WHOOP: register the app → OAuth connect and callback → poll in the daily job → add webhooks last, as an optimisation.
4. Add the 30-day resting-heart-rate roll-up shared by both providers.
5. Write an ADR covering provider choice, provenance level and device naming. Update `GLOSSARY.md` if a new term appears (for example "Wearable connection").

## 7. Sources

- WHOOP developer docs: https://developer.whoop.com/api/ · webhooks: https://developer.whoop.com/docs/developing/webhooks/ · v1→v2 migration: https://developer.whoop.com/docs/developing/v1-v2-migration
- WHOOP webhook guide (Hookdeck): https://hookdeck.com/webhooks/platforms/guide-to-whoop-webhooks-features-and-best-practices
- WHOOP API scope overview (Terra blog): https://tryterra.co/blog/whoop-api-data-access-permissions-limitations-2026
- Health Auto Export (App Store): https://apps.apple.com/app/id1115567069 · JSON format: https://github.com/Lybron/health-auto-export/wiki/API-Export---JSON-Format
- Aggregator pricing comparison (vendor-written; treat with caution): https://sahha.ai/compare/terra-alternatives/ · https://sahha.ai/compare/junction-alternatives/
