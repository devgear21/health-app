# `pnpm dev:synthetic` likely fails on Windows

Status: resolved

- `scripts/dev-synthetic.mjs:21,28` calls `spawn("pnpm", …)` without `shell: true`. On Windows, pnpm is a `.cmd` shim, and spawning it this way usually fails with ENOENT/EINVAL.
- `scripts/dev-synthetic.mjs:12` defaults `PRIVATE_STORAGE_ROOT` to `/tmp/health-app-synthetic/evidence`, which is not a meaningful default on Windows.

Not yet reproduced: Docker/Postgres was not running when this was logged. Confirm when the environment is up.
