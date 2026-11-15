# CI points at a non-existent `app/` folder and never runs DB tests

Status: needs-triage

- `.github/workflows/ci.yml:43,45,48` sets `working-directory: app`, but the repo root holds the app and there is no `app/` directory. The install, migrate and test steps will fail.
- CI never sets `RUN_DB_TESTS=1`, so every PostgreSQL integration test (including `tests/integration/season-lifecycle.test.ts`) is skipped. Playwright e2e does not run either.

Impact: no lifecycle or Simulation test is enforced on any change.
