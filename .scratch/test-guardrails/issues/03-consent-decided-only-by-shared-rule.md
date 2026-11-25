# A test fails when code decides consent without the shared tie rule

Status: ready-for-agent
Category: enhancement
Severity: high
Source: retro of the live-standings session, 2026-11-25

## Report

Issue `.scratch/bug-hunt/issues/19-consent-gates-use-shared-tie-rule.md` moved every consent gate onto `latestConsentDecisions`, but the new-measurement page was skipped and the gap lived only in a note for a human. It stayed wrong until commit `48f6c23`. Nothing would stop the next page from picking "the newest row" again.

Today every file that reads `consentEvents` to decide consent passes the rows through `latestConsentDecisions` (directly or via `currentConsentDecisions` / `healthDataWithdrawnAt`). Two files read consent for other reasons: `src/server/services/export-profile.ts` (the history in a data export) and `src/server/services/data-rights.ts` (row ids for erasure). `src/server/services/profile-settings.ts` only inserts.

## Agent Brief

**Category:** enhancement
**Summary:** A unit test scans `src/` and fails when a file reads consent events without going through the shared rule.

**Desired behavior:**
- Every file under `src/` that selects from `consentEvents` also references `latestConsentDecisions`, `currentConsentDecisions` or `healthDataWithdrawnAt`, or is on an explicit allowlist of non-decision reads.
- The allowlist starts as `export-profile.ts` and `data-rights.ts`, each with a one-line reason in the test.
- The failure message names the file and points at `src/server/services/consent-state.ts`.

**Acceptance criteria:**
- [ ] The test passes on the current tree.
- [ ] Re-adding the old query (order by `occurredAt` desc, `limit(1)`) to `src/app/measurements/new/page.tsx` makes it fail and name that file.
- [ ] It runs in `npm test` without a database.

**Out of scope:**
- Changing `latestConsentDecisions`.
