# Health Leaderboard

Private Phase B web application built only with synthetic data until launch approvals are recorded.

## Local setup

1. Run `pnpm install --frozen-lockfile`.
2. Run `docker compose up -d postgres mailpit`.
3. Run `pnpm dev:synthetic`. It migrates the database, idempotently loads a complete simulation fixture, and starts both the app and its background calculation/email worker.
4. Open `http://localhost:3000/sign-in` and use `tester@example.invalid` / `SyntheticTest123!`.

Set `SYNTHETIC_TEST_EMAIL` and `SYNTHETIC_TEST_PASSWORD` to override those local-only credentials. This workflow always keeps official activation disabled and does not assert legal, clinical, privacy, infrastructure, or production approval.

For the normal environment-driven workflow, copy `.env.example` to `.env.local`, set secrets, run `pnpm db:migrate` and `pnpm db:seed:synthetic`, then run `pnpm dev`.

WHOOP setup: run `bash scripts/setup-whoop.sh` (Git Bash works on Windows). It walks you through creating the WHOOP developer app, writes the WHOOP settings to `.env.local` and the Oracle VM, and finishes with a connect test from your own WHOOP account. It needs `curl`, `node` and SSH access to the VM. Background: `docs/wearable-integration-guide.md` §3.1.

Quality gates: `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.

`pnpm install` points git at `.githooks/`, whose pre-commit hook runs the typecheck and lint gates and refuses the commit if either fails. It checks the working tree, not just the staged changes, so an unstaged broken file also blocks a commit. The other gates are not run by the hook.

The seed command refuses to run unless `APP_DATA_MODE=synthetic`. The seeded account has all application roles so every test surface is reachable, but all records remain synthetic and the included season is simulation-only.

The seed builds the season the way real use would: 30 synthetic participants enter readings through the app's services, the calculation worker scores them and the result is published. So every score on the dev board comes from the engine. The season is dated relative to the day it was seeded and is ten days from its end. The cast includes one participant ranked on 5 of 6 markers, one unranked for missing VO₂ max, one who stays healthy all season, and the tester, whose HbA1c readings have lab reports attached. Every roster state shows: everyone competes except Synthetic 28 (awaiting a reply), 29 (declined) and 30 (left). A draft second season has everyone awaiting a reply, so the tester's home screen shows its roster notice. The tester has three friends, one incoming request (from Synthetic 08) and one sent (to Synthetic 10). Later runs keep the existing fixture. Set `SYNTHETIC_RESEED=1` to rebuild it with today's dates.
