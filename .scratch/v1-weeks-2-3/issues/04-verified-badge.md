# Verified / self-reported indicator and report-supported provenance

Status: done

Spec: `../spec.md`, "Verified badge". Glossary: **Verified**, **Provenance**.

Today `report_supported` is never assigned. Uploading an evidence file (`src/app/evidence-files/new`, `evidence_files` table) does not change provenance. Provenance is only shown in the reviewer queue.

Do:
- When an evidence file is linked to a measurement, that measurement counts as report-supported. Measurements are never edited, so do not mutate the measurement row. Derive provenance from the file link, or record it on the link instead.
- Verified = report-supported | `verified_import`.
- Show a per-marker ✓ on home, Progress and peer profile. Show "✓ N/6 verified" on the leaderboard row (counting the measurements actually scored).
- Wording: "Verified" / "Self-reported" only.

## Comments

2026-11-15: Done.
- `src/domain/evidence/verification.ts`: `effectiveProvenance()` treats a self-reported reading with an available attached report as report-supported. The stored measurement is never changed, and quarantining or deleting the file takes the status away again.
- A marker counts as verified when every reading behind its current score is verified.
- `src/server/services/verification.ts` looks up which readings are verified.
- Leaderboard rows show "✓ N/M verified" when at least one marker is verified (M = scored markers). Home marker rows show "✓ Verified" or "Self-reported".
- The upload page explains that attaching a report verifies the reading.
- The Progress page and peer profile reuse `verifiedMarkers()` (issues 05 and 06).
- Added a DB integration test (skipped locally with no test database).
