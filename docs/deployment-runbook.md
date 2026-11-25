# Deployment and recovery runbook

For this private friends-only competition the owner self-attests the launch gates (docs/adr/0002); `docs/policy-register.md` lists the basis for each flag and when to set it.

## First owner

On a fresh real-data database, after migrations, create the group and the owner's account once:

```
GROUP_NAME="Friends" OWNER_NAME="Your name" OWNER_EMAIL=you@example.com OWNER_PASSWORD='at-least-12-chars' pnpm owner:bootstrap
```

The owner gets every role, signs in, completes the welcome steps like any participant, and invites friends from Admin → Members. The script refuses to run if a group already exists.

## Running it on your own PC

For a private group run from one PC: Docker Desktop running (`docker compose up -d` starts Postgres and Mailpit), a gitignored `.env.local` with the real-data settings (database `health_app_local`, kept apart from the test database), then:

```
pnpm local
```

It migrates, builds when the code has changed (`pnpm local --rebuild` forces it), and serves the app plus the job worker on `PORT` (3001). Emails, including invitations, land in Mailpit at http://localhost:8025; copy the link from there to the person you invited. To share outside this PC, point an ngrok tunnel at the port, set `APP_BASE_URL` and `BETTER_AUTH_URL` to the https ngrok address, and restart; everyone, including you, then uses that address.

## Launch-gate audit

Run `pnpm launch:audit` with the exact deployment environment before enabling real-person intake or official competition. The command emits only bounded gate names and statuses and exits non-zero unless every gate for both phases is verified. A green dry run with invented values is a software test, not approval evidence.

Real-person pilot readiness requires production deployment, real-data mode, legal readiness, an approved privacy notice and retention policy, processor arrangements, named operational owners, incident response, transport security, storage encryption and a completed restore drill. Official competition additionally requires clinical review, parity against the approved live sheet, all policy decisions, and the explicit activation switch.

Store the command output with the approver, evidence reference and timestamp for every `*_VERIFIED=true` attestation. Never set an attestation solely to make startup or the audit pass.

## Runtime boundary

Production containers must set `DEPLOYMENT_ENVIRONMENT=production`. Startup then fails unless:

- `BETTER_AUTH_URL` is HTTPS;
- `DATABASE_URL` requires PostgreSQL TLS (`sslmode=require`, `verify-ca`, or preferably `verify-full`);
- `PRIVATE_STORAGE_ROOT` is an absolute, non-temporary path;
- the reverse proxy strips incoming forwarding headers and sets the trusted client address;
- transport security, backing-storage encryption, and backup/restore verification are explicitly recorded.

Real-person mode additionally requires recorded legal/privacy and incident-response readiness. Official activation additionally requires real-person mode. Boolean environment flags are attestations backed by external evidence; setting a flag without that evidence is not verification.

The reverse proxy terminates modern TLS, redirects HTTP to HTTPS, sets HSTS after validation, limits request bodies, strips client-supplied `X-Forwarded-*`/`X-Real-IP`, and supplies its own trusted values. Only the proxy may reach the application port. PostgreSQL and private storage are never public.

## Health probes

- `GET /api/health/live` proves the process can answer HTTP. It has no dependency checks.
- `GET /api/health/ready` verifies PostgreSQL, readable/writable/searchable private storage, and deployment attestations. A failed check returns 503 with bounded component states and no connection strings, paths, exceptions, or health data.

The container health check uses readiness. An orchestrator should stop routing new requests before termination and allow active requests to drain.

## Encrypted backup

Prerequisites: PostgreSQL client tools compatible with the server, `gpg`, `tar`, an offline-controlled GPG recipient public key, and an output destination on approved encrypted storage outside `PRIVATE_STORAGE_ROOT`.

```bash
BACKUP_GPG_RECIPIENT='operations-backup-key@example.invalid' \
DATABASE_URL='postgresql://...?...sslmode=verify-full' \
PRIVATE_STORAGE_ROOT='/encrypted/health-app/evidence' \
pnpm backup:create '/encrypted-backups/health-app/2026-10-23.tar.gpg'
```

The command creates a PostgreSQL custom-format dump, copies private objects without following symlinks, records SHA-256 and byte length for the database and every object, archives the manifest with the content, encrypts to the recipient, and removes plaintext temporary files. It refuses overwrite and refuses writing beneath private storage.

Verify every produced artifact immediately and during scheduled integrity checks:

```bash
pnpm backup:verify '/encrypted-backups/health-app/2026-10-23.tar.gpg'
```

Verification decrypts into a private temporary directory, rejects archive path traversal, and checks every byte against the encrypted manifest. A successful verification does not prove restore readiness.

## Staging restore drill

Restore is intentionally staging-only and destructive to the named staging database. The private-storage target must not exist. Never point these variables at production.

```bash
RESTORE_TARGET=staging \
RESTORE_CONFIRM=RESTORE_STAGING_DATABASE_AND_PRIVATE_STORAGE \
TARGET_DATABASE_URL='postgresql://staging_restore:...@staging-db/health_restore?sslmode=verify-full' \
TARGET_PRIVATE_STORAGE_ROOT='/encrypted/staging/health-restore' \
pnpm backup:restore:staging '/encrypted-backups/health-app/2026-10-23.tar.gpg'
```

After restore:

1. Run migrations in check/apply mode appropriate to the deployment release.
2. Start the app against staging and require readiness 200.
3. Compare database row counts for participants, measurements, evidence files, audit events, seasons, snapshots and publications against the source backup record.
4. Download a season-review bundle and verify its manifest.
5. Sample authorized evidence-file reads and verify stored hashes; confirm unauthorized access remains denied.
6. Record start/end time, recovery-point timestamp, recovery-time duration, artifact ID, application commit, PostgreSQL versions, verifier identity, discrepancies and remediation.
7. Destroy the restored staging data under the approved test-data disposal procedure.

Only after a successful documented drill may `BACKUP_RESTORE_VERIFIED=true` be set for the corresponding deployment. Repeat after material storage/database changes and on the approved schedule.

## Incident and rollback

If integrity, confidentiality, or authorization is in doubt: disable real intake and official activation, preserve append-only audit records, rotate affected credentials, isolate the deployment, record timestamps and scope, and follow the approved incident-response and notification process. Application rollback must not roll the database backward blindly; use forward-compatible migrations or a reviewed recovery plan.

## Evidence record

For each production attestation retain: control name, environment, approver, timestamp, evidence link or artifact identifier, expiry/review date, related commit/image digest, and remediation owner. Secrets, raw health values, database dumps and private objects must never be pasted into tickets or logs.
