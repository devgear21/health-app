# Tests seed a signed-in participant through one shared helper

Status: ready-for-agent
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
- [ ] The e2e spec seeds its participant through the helper and still passes.
- [ ] Integration tests that seed an onboarded participant by hand use it, and the suite still passes.
- [ ] Removing the scoring-profile insert from the helper makes the e2e test fail on the `/dashboard` redirect.

**Out of scope:**
- Changing what onboarding requires.
