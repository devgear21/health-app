# Tests seed a signed-in participant through one shared helper

Status: done
Category: enhancement
Severity: medium
Source: retro of the live-standings session, 2026-11-25

## Report

`tests/e2e/participant-surfaces.spec.ts` seeds its participant with hand-written SQL. When commit `6cb5c01` made the dashboard require a participation acknowledgement, a health-data grant and a scoring profile (`onboardingStep` in `src/domain/profiles/scoring-attributes.ts`), the e2e data was not updated. For about a week every e2e run was redirected to `/welcome`, and nothing linked the failure to its cause. Fixed by hand in commit `475c162`.

## Agent Brief

**Category:** enhancement
**Summary:** One helper in `tests/helpers/` seeds a participant who has finished onboarding, and the e2e and integration tests use it.

**Desired behavior:**
- `seedOnboardedParticipant(pool, { groupId, userId, ... })` inserts the participant, both consents and a scoring profile, and returns what cleanup needs (or provides a matching cleanup function).
- The e2e spec and integration tests that hand-seed an onboarded participant use it.
- A one-line comment on `onboardingStep` points at the helper, so the next change to onboarding updates both.

**Acceptance criteria:**
- [x] The e2e spec seeds its participant through the helper and still passes.
- [x] Integration tests that seed an onboarded participant by hand use it, and the suite still passes.
- [x] Removing the scoring-profile insert from the helper makes the e2e test fail on the `/dashboard` redirect.

**Out of scope:**
- Changing what onboarding requires.

## Comments

No integration test seeded a fully onboarded participant by hand. `data-rights` adds a health-data grant and a profile as erasure input, `season-lifecycle` adds only a profile, and the evidence and import tests add only a health-data grant. Their setups test something else, so they were left as they are. `tests/integration/onboarded-participant-fixture.test.ts` checks the helper through `onboardingStep`. Removing the scoring-profile insert makes the e2e sign-in land on `/welcome` instead of `/dashboard`.
