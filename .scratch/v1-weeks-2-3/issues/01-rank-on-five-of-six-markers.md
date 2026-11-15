# Rank on 5 of 6 markers with required VO₂ max

Status: done

Spec: `../spec.md`, "Ranking coverage".

Today any missing active marker makes the participant provisional on every board (`src/domain/scoring/engine.ts:25-34`, ranks in `src/server/jobs/calculation-worker.ts:62-64,152-154`). There is no setting.

Do:
- Add `minimumMarkers` (default 5) and `requiredMarkers` (default `["vo2"]`) to the scoring configuration contract (`src/contracts/seasons.ts`). Validation: `minimumMarkers` ≤ number of active markers, and required markers ⊆ active markers.
- In the engine, a participant is ranked when the covered markers (eligible + comparable baseline and current) number ≥ `minimumMarkers` and include all required markers. Share uncovered weights proportionally across covered markers for both health and improvement. Generalise `withoutBodyFat()` in `src/domain/policies/config.ts:35-45` rather than duplicating it.
- Expose covered markers / incomplete on the snapshot/projection so the UI can show "5/6".
- Unranked reasons name the missing required marker or the shortfall.

Tests:
- 6/6 unchanged vs current results.
- 5/6 with HbA1c missing: ranked, scores out of 100, Incomplete.
- VO₂ missing: unranked with reason.
- 4/6: unranked.
- Improvement ≥ 0 still holds.

## Comments

2026-11-15: Done.
- `ScoringConfig` gains optional `minimumMarkers` / `requiredMarkers`. Configurations without them keep full coverage and the same reason codes, so frozen seasons are unchanged.
- The engine shares missing weights through `shareWeights()`, which now also backs `withoutBodyFat()`.
- The trace adds `coveredMarkers`, `missingMarkers` and a per-marker `configuredWeight`. `weight` is the weight actually applied.
- New reason codes: `coverage:required_marker_missing:<marker>`, `coverage:below_minimum:<n>_of_<min>`. A ranked Incomplete participant keeps their missing markers' reasons.
- The "Verified completion" badge now needs all markers.
- Admin default rules use 5 / `["vo2"]`.
- Unit, parity, property and simulation suites pass. DB integration tests were skipped (no test database).
