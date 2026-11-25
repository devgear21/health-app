# The e2e response-time check measures a warm server

Status: ready-for-agent
Category: bug
Severity: low
Source: retro of the live-standings session, 2026-11-25

## Report

`tests/e2e/participant-surfaces.spec.ts` asserts the p95 of 15 authenticated reads is under 2 s. Run right after `npm run build`, mobile measured 3.5 s and failed while every behaviour check passed; the rerun passed. The first requests to a just-started standalone server include compilation and cache warm-up, so the check fails for reasons unrelated to the code.

## Agent Brief

**Category:** bug
**Summary:** The timing budget samples only after the server is warm, and its failure is reported apart from behaviour failures.

**Desired behavior:**
- A few unmeasured warm-up reads of the same pages happen before sampling.
- The timing check is its own `test(...)`, so a timing failure is not reported as a broken surface.
- The 2 s p95 budget is unchanged.

**Acceptance criteria:**
- [ ] `npm run build && npm run test:e2e` passes on both projects three runs in a row.
- [ ] Slowing one sampled page artificially (e.g. a temporary 3 s delay) still fails the timing test.

**Out of scope:**
- Changing the budget or the pages sampled.
