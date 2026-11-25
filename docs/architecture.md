# Architecture record

## Selected foundation

- Next.js 16.4 App Router, React 19.3, strict TypeScript 5.9 and Node 22 or newer.
- PostgreSQL 18 for local development and a supported stable PostgreSQL release in deployment.
- Drizzle ORM and reviewable SQL migrations. The migration role is separate from the ordinary application role.
- Decimal.js with precision 40 and half-up canonical serialization for scoring.
- Vitest and fast-check for domain behavior; Playwright for browser acceptance; disposable PostgreSQL for integration tests.
- One deployable repository/image for web and worker processes; private filesystem storage behind an adapter.

The foundation follows the current Next.js active-LTS line and React 19.3. Exact resolved versions are pinned in `package.json` and `pnpm-lock.yaml`. M3 pins Better Auth 1.7.12 and Drizzle ORM 0.45.2. The four core auth tables were produced with the official Better Auth CLI, adapted to the project's UUID and `timestamptz` invariants, and are included in the ordinary reviewable Drizzle migration stream. The Next.js handler is mounted at `/api/auth/[...all]`; public sign-up is disabled, verified email is required, and password resets revoke other sessions. Sessions last 30 days and renew at most daily while in use; the root layout asks the auth API for the session once per app open, because server-rendered pages cannot set the renewed cookie.

Better Auth's client-facing endpoints use its PostgreSQL rate-limit storage in every environment. The custom invitation-acceptance endpoint additionally uses a hashed client/token fingerprint in `rate_limit_buckets`, requires same-origin JSON, returns only verification-delivery state, and maps all invite lifecycle failures to one public error. Reverse-proxy deployment must strip and set `X-Real-IP`; the application never stores the raw address in its rate-limit key.

Authentication and invitation mail is committed to the PostgreSQL outbox before delivery. A separate Nodemailer 10.2 worker claims one ready row with `FOR UPDATE SKIP LOCKED`, a UUID lease and a 60-second expiry. Success records `sent_at`; transient failures release the lease and use capped exponential backoff; the database receives only bounded error categories, never SMTP responses or credentials. Local integration tests deliver through Mailpit.

Participant-controlled profile fields are separate from reviewer-managed scoring attributes. Alias, time zone and the three-level peer visibility preset remain on the stable participant identity; `scoring_profiles` is effective-dated and versioned, closes the prior version transactionally, and records correction lineage without rewriting history. The peer projection is allow-list based and cannot emit age band, reference category or verified height. Consent is an append-only event stream keyed by purpose and privacy-notice version; effective state is derived from the latest dated event rather than overwriting prior decisions.

Password recovery uses Better Auth's one-hour, single-use verification values. Requests return the same public response for known and unknown addresses, delivery uses the ordinary outbox, a successful reset consumes the token and revokes existing sessions, and the UI never exposes whether an account exists.

Manual measurement intake is consent-gated and append-only. Marker-specific input contracts preserve the submitted payload and unit while producing a separately versioned canonical payload. Every row records capture instant, source time zone, method/device, provenance, a human actor or service identity, a source-event ID and a hash over the full semantic event. Equal replays return the original ID; reuse with changed time, method, device, value or correction target is rejected. Corrections point to the preserved prior row, and a database unique constraint prevents correction forks. Plausibility checks create neutral intake flags and never silently discard or diagnose a value; self-reported data remains provisional until the evidence lifecycle advances it.

Evidence review is reviewer-only; competition administration does not implicitly grant raw measurement or file access. Decisions are append-only, reasoned and audited against the stable measurement identity. Superseded originals cannot receive new review decisions. Participant correction/dispute requests likewise retain an append-only event history; reviewers or competition administrators may respond, and resolution is a database-checked terminal state rather than a rewrite.

Private evidence objects are stored outside the public web tree under two randomized UUID path segments and exclusive `0600` permissions. Uploads require both health-processing and file consent, enforce a bounded size and allow-list, validate PDF/JPEG/PNG signatures or UTF-8 CSV content, sanitize display names, and persist SHA-256 plus non-secret metadata. Every read revalidates length and hash, requires an active owner or reviewer authorization, returns `no-store`/`nosniff` headers, and appends an access audit. Database exports include only file metadata—never storage keys or bytes. Deployment remains blocked until transport security and encrypted backing storage are verified.

## Boundaries

`src/domain` has no database, framework, storage, email, or authentication dependency. Database, job, storage and authentication modules are server-only. Official configuration activation is denied unless the stored approval requirements are complete; synthetic simulations may use draft configurations.
