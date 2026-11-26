# Five server services hash JSON with keys sorted by locale

Status: needs-triage
Category: bug
Severity: low
Source: retro on issue 18 (2026-11-26)

## Report

Issue 13 fixed `canonicalJson` in `src/domain/exports/review-bundle.ts` to sort object keys by UTF-16 code unit. Five server services still carry their own private copy that sorts with `localeCompare`, so their hashes depend on the runtime's ICU data and don't match standard sorted-keys tools:

| File | Hash | Stored in | Recomputed and compared later? |
| --- | --- | --- | --- |
| `src/server/services/submit-measurement.ts:24` | `payloadHash` (via `hashPayload`) | `measurements.payloadHash` | Yes: a replay with a matching hash returns the existing row (L105) |
| `src/server/services/import-measurements.ts:18` | `payloadHash` | `measurements.payloadHash` | Yes: a mismatch is an `idempotency_conflict` (L116) |
| `src/server/services/season-lifecycle.ts:25` | `contentHash` of a scoring config | `scoring_configs.contentHash`, audit metadata | Not that I found |
| `src/server/services/publications.ts:26` | `manifestHash` | publication row, audit metadata | Not that I found |
| `src/server/services/request-calculation.ts:20` | `inputHash` of the run manifest | calculation run | Not that I found |

The five copies are the same function, which is how the issue 13 fix missed them. `review-bundle.ts` already exports the correct `canonicalJson` and `sha256Canonical`.

## Question for triage

Changing the sort changes a hash only when an object has keys that order differently under the two comparisons (typically keys that differ in case at the same position, such as `B` vs `a`). The payload keys look like plain camelCase, so existing stored hashes may not change at all. Before fixing, someone needs to decide:

- Are there stored measurement payload hashes that the new order would change? If so, a replay of an old submission or import would report a conflict instead of matching.
- Should the fix be done in place, like issue 13, or does any stored hash need migrating or versioning?

## Possible fix

- All five services import `canonicalJson` (or `sha256Canonical`) from one shared module instead of keeping private copies.
- A lint rule (`no-restricted-syntax` on `FunctionDeclaration[id.name='canonicalJson']` outside that module) stops new copies.

## Comments
