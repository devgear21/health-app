# Consent gates on writes break timestamp ties differently from latestConsentDecisions

Status: needs-triage
Category: bug
Severity: low
Source: code review of issue 06 (ACC-1), 2026-11-25

## Report

Issue 06 made `latestConsentDecisions` independent of input order: on an `occurredAt` tie, `withdrawn` wins. Several other places still find the latest decision themselves, using `ORDER BY occurred_at DESC, created_at DESC` and taking the first row. On a tie, the most recently *recorded* event wins instead.

- `src/server/services/evidence-files.ts` (upload, around line 58)
- `src/server/services/submit-measurement.ts` (around line 61)
- `src/server/services/import-measurements.ts` (around line 85)
- `src/app/measurements/new/page.tsx` (around line 51)
- `src/app/evidence-files/new/page.tsx` (around line 24)

These rules are deterministic, but they don't agree with the shared rule. If a grant and a withdrawal share an instant and the grant was recorded later, the owner can still upload and submit measurements, while scoring and reviewer downloads treat consent as withdrawn.

## Suggested fix

Load the purpose's events and call `latestConsentDecisions` (or a small helper over it) at each site, so there is one tie rule.
