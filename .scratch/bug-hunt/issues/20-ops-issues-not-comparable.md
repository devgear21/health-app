# Operations evidence issues ignore baseline/current method or device changes

Status: needs-triage
Category: bug
Severity: low
Source: code review of issue 07 (EVID-4), 2026-11-25

## Report

When a marker's current evidence is eligible but not comparable with the baseline, the engine emits only `<marker>:not_comparable` (`src/domain/scoring/engine.ts`). The specific `method_changed` or `device_changed` reason stays on the marker's current reasons and is not forwarded. `not_comparable` is classified as `ignored` in `src/domain/operations/evidence-issues.ts` (as the old keyword matching effectively did), so a participant who switched device between baseline and current never appears on the operations list.

Also worth deciding: `body_fat_comparability_mismatch` (mixed method, instrument or condition inside one window) is `ignored`, while the VO2 equivalent `vo2_method_or_device_mismatch` is a `method_mismatch`.

## Options

- Forward the comparability reasons alongside `not_comparable` in the engine, so `method_changed`/`device_changed` reach the projection.
- Or give `not_comparable` its own operations category.
