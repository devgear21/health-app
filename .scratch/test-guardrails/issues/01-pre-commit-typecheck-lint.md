# Commits run typecheck and lint first

Status: done
Category: enhancement
Severity: medium
Source: retro of the live-standings session, 2026-11-25

## Report

The repo has no pre-commit hook. Typecheck and lint only run when someone remembers, and CI is broken (see `.scratch/simulation-run-testing/issues/03-ci-wrong-directory-and-no-db-tests.md`), so nothing enforces them.

## Agent Brief

**Category:** enhancement
**Summary:** `git commit` runs `pnpm typecheck && pnpm lint` and stops the commit if either fails.

**Desired behavior:**
- A committed hook runs typecheck and lint. The slow suites (unit, integration, e2e) stay in CI.
- The hook installs itself on `pnpm install` (a `prepare` script), so a fresh clone gets it with no manual step.
- It works from Git Bash on Windows and from a POSIX shell.

**Acceptance criteria:**
- [x] A commit with a type error or a lint error is refused, with the tool's output shown.
- [x] A clean commit goes through.
- [x] After `pnpm install` in a fresh clone, the hook is active.

**Out of scope:**
- Running tests in the hook.
- CI changes (simulation-run-testing issue 03).
