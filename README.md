# Health Leaderboard

Private Phase B web application built only with synthetic data until launch approvals are recorded.

## Local setup

1. Run `pnpm install --frozen-lockfile`.
2. Run `docker compose up -d postgres mailpit`.
3. Run `pnpm dev:synthetic`. It migrates the database, idempotently loads a complete simulation fixture, and starts both the app and its background calculation/email worker.
4. Open `http://localhost:3000/sign-in` and use `tester@example.invalid` / `SyntheticTest123!`.

Set `SYNTHETIC_TEST_EMAIL` and `SYNTHETIC_TEST_PASSWORD` to override those local-only credentials. This workflow always keeps official activation disabled and does not assert legal, clinical, privacy, infrastructure, or production approval.

For the normal environment-driven workflow, copy `.env.example` to `.env.local`, set secrets, run `pnpm db:migrate` and `pnpm db:seed:synthetic`, then run `pnpm dev`.

Quality gates: `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.

The seed command refuses to run unless `APP_DATA_MODE=synthetic`. The seeded account has all application roles so every test surface is reachable, but all records remain synthetic and the included season is simulation-only.
