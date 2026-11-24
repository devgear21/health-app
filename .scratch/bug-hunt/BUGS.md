# Bug hunt: 2026-11-24

Status: triaged 2026-11-24. One issue file per bug is in `issues/`; each issue file is the authoritative brief.

## Triage index

| # | Bug | Severity | State |
|---|---|---|---|
| [01](issues/01-vo2-latest-qualifying-run.md) | SCORE-2: VO₂ with mixed wearables | high | resolved |
| [02](issues/02-waist-latest-qualifying-pair.md) | SCORE-1: waist latest qualifying pair | high | ready-for-agent |
| [03](issues/03-csv-vo2-bodyfat-unit.md) | EVID-1: CSV unit for VO₂ and body fat | high | ready-for-agent |
| [04](issues/04-evidence-file-download-after-consent-withdrawal.md) | FILE-1: file download after consent withdrawal | high | ready-for-agent (decision: block downloads) |
| [05](issues/05-sleep-comparability-all-nights.md) | SCORE-3: sleep comparability | medium | ready-for-agent |
| [06](issues/06-consent-tie-withdrawn-wins.md) | ACC-1: consent tie, withdrawn wins | medium | ready-for-agent |
| [07](issues/07-ops-issues-include-waist.md) | EVID-4: ops list drops waist | medium | ready-for-agent |
| [08](issues/08-csv-impossible-values.md) | EVID-2: impossible CSV values | medium | ready-for-agent |
| [09](issues/09-most-improved-requires-improvement.md) | SCORE-4: Most Improved with no improvement | low | ready-for-agent |
| [10](issues/10-reject-zero-weight-active-marker.md) | SCORE-5: zero-weight active marker | low | ready-for-agent (decision: reject at save) |
| [11](issues/11-graph-range-month-end.md) | ACC-2: graph month-end ranges | low | ready-for-agent |
| [12](issues/12-prod-storage-root-tmp.md) | ACC-3: `/tmp` storage root | low | ready-for-agent |
| [13](issues/13-canonical-json-code-point-sort.md) | ACC-4: canonical JSON sort | low | ready-for-agent (decision: fix v1 in place) |
| [14](issues/14-review-export-strip-measurement-ids.md) | ACC-5: export trace ids | low | ready-for-agent |
| [15](issues/15-csv-text-after-closing-quote.md) | EVID-3: CSV after closing quote | low | ready-for-agent |
| [16](issues/16-scoring-form-trim-numbers.md) | EVID-5: form whitespace | low | ready-for-agent |
| [17](issues/17-season-contract-calendar-dates.md) | EVID-6: impossible season dates | low | ready-for-agent |
| [18](issues/18-evidence-sort-by-instant.md) | EVID-7: sort by instant | low | ready-for-agent |

The remaining unconfirmed suspicions below stay `needs-triage` until someone writes a test that reproduces them. The file-consent suspicion was confirmed and became issue 04.

Branch `live-standings`, tested against the uncommitted working tree.

Every confirmed bug below has an `it.fails` test, so the suite stays green. When a bug is fixed, its test starts "unexpectedly passing": switch that test to a plain `it` and keep it as the regression test.

- `tests/bug-hunt/scoring.test.ts`: SCORE-*
- `tests/bug-hunt/evidence.test.ts`: EVID-*
- `tests/bug-hunt/access-scheduling.test.ts`: ACC-*

Run with `pnpm vitest run tests/bug-hunt`. Current result: 20/20 expected failures.

## Baseline (existing suites)

| Check | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm lint` | pass |
| `pnpm test` (unit, property, parity, simulation invariants) | 420 passed, 22 skipped |
| `RUN_DB_TESTS=1 pnpm test:integration` | 50/52 with `.env.example` settings. The 2 failures are environment-only (see Environment notes). |

## Confirmed bugs

Severity: **High** = wrong standings or a privacy/security problem a user could hit. **Medium** = wrong output in a plausible case. **Low** = edge case, latent, or cosmetic.

### High

**SCORE-1: A waist marker loses an earlier valid pair as soon as one newer stray reading arrives**
- Code: `src/domain/calculation/participant.ts:116`. `selected.slice(-minimumReadings)` only ever looks at the newest 2 readings.
- Example: tape readings 90 / 90.4 cm on 03-05, then 95 cm on 03-10. The marker goes provisional (`waist_duplicate_spread_exceeded`) instead of scoring from the valid pair.
- Intent: the code comment says "Latest qualifying evidence wins". So does story 7 in `.scratch/live-standings/spec.md`. One extra reading can unrank a participant.

**SCORE-2: VO₂ max goes provisional when the window holds mixed wearable devices, even though qualifying evidence exists**
- Code: `participant.ts:157-161`. `wearableSet` is *every* wearable reading in the window. `aggregateVo2` then rejects the whole set on a device or method mismatch. Nothing falls back to a qualifying subset or to an in-window lab test.
- Example A: 3 readings from watch A, then 1 from watch B. Result: `vo2_method_or_device_mismatch`.
- Example B: a valid lab test on 03-01, then mixed wearables afterwards. The lab test is discarded.
- VO₂ is the default required marker, so this unranks people.

**EVID-1: CSV import ignores the unit column for VO₂ max and body fat**
- Code: `src/domain/imports/structured-csv.ts:86` and `:90`. The unit is hardcoded to `ml/kg/min` / `%`.
- Example: `vo2_max,3200,ml/min` is stored as 3200 ml/kg/min, and `body_fat,18,kg` as 18 %. Both are stored with `verified_import` provenance.
- Every other marker validates its unit, and an existing test rejects resting heart rate in `mmHg`.

### Medium

**SCORE-3: Sleep comparability only looks at the first night in the window**
- Code: `participant.ts:148`. The signature comes from `selected[0]`, and `aggregateSleepDays` never checks that method and device match across nights.
- Example: 1 night on ring A, then 12 nights on watch B. This is marked `comparable: true` against a ring-A baseline, so progress is computed across different devices.
- Contradicts the GLOSSARY "Comparable" definition and spec story 11.

**ACC-1: The consent outcome depends on array order when two events share a timestamp**
- Code: `src/domain/profiles/consent.ts:12`. A strict `>` means the first event in the array wins a tie. Callers pass rows fetched without `ORDER BY` (`calculation-worker.ts:114`, `dashboard/page.tsx:48`, `profile-settings.ts:63`).
- Example: granted and withdrawn at the same millisecond (for example a double-submit). `[granted, withdrawn]` gives `granted`, so a withdrawn participant can keep being scored.
- An existing test, "is independent of submission order", states the intent. Rare in practice; the safe tie-break is withdrawn.

**EVID-4: The operations evidence-issues list drops waist problems**
- Code: `src/domain/operations/evidence-issues.ts:26-30`. No keyword matches `waist_required_readings` or `waist_protocol_mismatch`, so both are silently skipped.
- Impact: the most common "missing waist evidence" case never shows up for operators.

**EVID-2: Impossible values pass the CSV parser and then surface as "persistence error"**
- Code: `structured-csv.ts:116-131`. Only the shape is validated. `normalizeManualMeasurement` then throws a `RangeError`, which `import-measurements.ts` reports as `persistence_error`.
- Example: resting heart rate `0` bpm, or sleep `1500` minutes. These should fail as `invalid_measurement`.

### Low

**SCORE-4: Most Improved Overall is awarded when nobody improved**
- Code: `src/domain/engagement/category-awards.ts:38`. Board awards go to `improvementRank === 1` with no `> 0` check. Marker awards do check (line 45).
- The doc comment on lines 29-30 and `docs/implementation-summary.md:314` say an award nobody earned is left out.

**SCORE-5: A config that passes validation crashes the calculation**
- Code: `engine.ts:59` calls `shareWeights`, which throws at `src/domain/policies/config.ts:49`. `validateConfig` allows active markers with weight 0.
- Example: if a participant only covers zero-weight markers, the engine throws "remaining marker weight must be positive". That fails the run for everyone.

**ACC-2: The 6-month and 12-month graph ranges start on the wrong day at month ends**
- Code: `src/domain/dashboard/progress.ts:74`. `setUTCMonth` overflows.
- Example: on 2026-08-31, "6m" starts 2026-03-03 instead of 02-28, so readings from 03-01 and 03-02 are dropped. Leap day 2028-02-29 with "12m" starts 2027-03-01.

**ACC-3: Production env validation accepts `/tmp` itself as private storage**
- Code: `src/domain/deployment/environment.ts:43`. The check is `startsWith("/tmp/")`, so `/tmp` passes. It only matters if an operator sets this value by mistake.

**ACC-4: The review-bundle canonical JSON sorts keys with `localeCompare`**
- Code: `src/domain/exports/review-bundle.ts:7`. `{a, B}` is sorted `a, B`; code-point order is `B, a`. The "sorted-json-v1" hash then depends on the runtime's ICU/locale and can't be independently recomputed with standard tools.

**ACC-5: The review export's sanitized trace still contains measurement ids**
- Code: `review-bundle.ts:17-22` only deletes top-level `evidence`. `markers[*].baselineSelectedIds` and `markers[*].currentSelectedIds` remain.
- An existing test asserts the ids must be absent. It passes only because its fixture leaves them out of `markers`.

**EVID-3: CSV text after a closing quote is glued onto the field**
- Code: `structured-csv.ts:66`. `"Laboratory test"x` parses as `Laboratory testx`. The mirror case, text before an opening quote, is rejected.

**EVID-5: The scoring form passes its checks, then crashes on save when a number has surrounding spaces**
- Code: `src/domain/policies/scoring-form.ts:128-134`. `new Decimal(values.X)` is called without trimming, but `checkScoringForm` trims. A weight of `"25 "` passes the checks, then save throws a `DecimalError` with no user-facing message.

**EVID-6: The season contract accepts impossible dates**
- Code: `src/contracts/seasons.ts:7`. The regex only checks the shape, so `2026-02-30` passes and fails later in Postgres.

**EVID-7: Evidence selection filters by instant but sorts by string**
- Code: `src/domain/evidence/selection.ts:14`. It uses `localeCompare`. Timestamps with mixed offsets sort wrongly, so "latest wins" picks the wrong reading. Latent: the worker normalises timestamps to `Z` today.

## Unconfirmed suspicions (no test; worth a look during triage)

- `submit-measurement.ts:38` normalises outside a try, so a manual `0` value likely surfaces as an unhandled `RangeError` rather than a validation error.
- Sleep nights aren't de-duplicated, so two entries for one night both count in the average.
- Manual resting heart rate doesn't check method and device consistency across mornings. Probably the same class as SCORE-3.
- After a marker expires, one new non-qualifying reading changes the reason from `*_evidence_expired` to `*_minimum_readings`, so the "expired" note disappears.
- The access matrix gives consent-history view only to `competition_admin`, while `manage_data_rights` also allows `product_owner`.
- `whats-due.ts:97-100`: while auto-publishing is paused, a marker past `expiresOn` may get neither a warning nor an expired notice.
- `verifyRecoveryContents` (`recovery.ts:32`) doesn't reject archive files that are missing from the manifest.
- The scoring form doesn't require a healthy band for a newly weighted marker, but the server config rejects one without it.

- **Found while implementing issue 01 (fails at HEAD too, so not caused by the fix):** in `pnpm test:simulation`, the test "leaves missing recent evidence provisional, never zero" (`tests/simulation/simulation-run.test.ts:90`) expects `sleep:sleep_evidence_missing` but gets other reason codes. The live-standings expiry work may now report `sleep_evidence_expired` instead; check which one is intended.

## Environment notes (not code bugs)

- `health_app_local` (used by `.env.local`) is 4 migrations behind (27 of 31, missing 0028+). Run `pnpm db:migrate` against it. Running integration tests with `.env.local` fails 9 tests for this reason and because it is in `real`/official mode.
- `evidence-files.test.ts` expects file mode `0600`. On Windows, NTFS reports `0666`, so the check only passes on Linux/macOS.
- `data-rights.test.ts` "executes an approved policy-versioned erasure" only passes with `RETENTION_POLICY_VERIFIED=true RETENTION_POLICY_VERSION=synthetic-test-v1`. With `.env.example` settings it fails on `retention_policy_unverified`. The test should set its own env.
- 12 stale `vitest` node processes from 2026-11-19 are still running on this machine.
