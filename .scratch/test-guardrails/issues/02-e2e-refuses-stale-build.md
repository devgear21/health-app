# The e2e server refuses to serve a build older than the source

Status: ready-for-agent
Category: bug
Severity: high
Source: retro of the live-standings session, 2026-11-25

## Report

`npm run test:e2e` starts `scripts/start-e2e-server.mjs`, which serves whatever is in `.next/standalone`. On 2026-11-25 that build was from 2026-11-19 while `src/` had changed that day, so the browser tests would have passed or failed against six-day-old code with no warning. It was only noticed by comparing file timestamps by hand.

## Agent Brief

**Category:** bug
**Summary:** The e2e server fails fast when the production build is older than the code it should be testing.

**Desired behavior:**
- Before starting, the script compares the build's time with the newest file under `src/` (and `public/`, `next.config.ts`).
- If the build is missing or older, it exits non-zero with: run `npm run build` first. It does not build by itself, so a slow build never hides inside a test run.
- Playwright's `reuseExistingServer` still lets an already-running server be used.

**Acceptance criteria:**
- [ ] Touching a file in `src/` after a build makes `npm run test:e2e` fail with that message.
- [ ] A fresh `npm run build` followed by `npm run test:e2e` runs the tests.
- [ ] No build at all gives the same message, not a module-not-found error.

**Out of scope:**
- Making the build faster.
