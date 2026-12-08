# Retention and controlled erasure runbook

Status: implementation draft. This document is not an approved retention schedule and does not authorize real-person intake or destructive execution. `RETENTION_POLICY_VERIFIED` must remain `false` until the controller records an approved version, lawful bases, owners, time periods and jurisdiction-specific advice.

## Decision boundary

A participant deletion request has three review outcomes:

- `approved_for_execution`: no applicable retention exception remains; the controlled executor may proceed only under the approved policy version.
- `retained_under_exception`: some or all requested data must be retained; the operator records the specific category, lawful basis and expiry/review date in the rationale.
- `request_invalid`: the request cannot be matched or is otherwise invalid; the operator records why and how the participant can correct it.

An approval record is not itself deletion. Destructive execution must be separately confirmed, idempotent, audited and independently verified.

## Required inventory before execution

The executor must inventory, at minimum:

1. account identity, credentials, sessions and provider tokens, including wearable Device Connections (sealed WHOOP tokens, the Apple ingest token hash);
2. membership, role grants, profile attributes and optional photo;
3. consent and scoring-profile history;
4. measurements, reviews, correction lineage, imports, private evidence objects, Marker Source choices and raw wearable daily values;
5. disputes and their event history;
6. calculation snapshots, badges and published leaderboard history;
7. audit records, notification records and encrypted backup copies.

Open disputes, published snapshots, active legal holds, or an unapproved retention policy must block automatic erasure and require `retained_under_exception` or a narrower recorded execution plan. The system must not mutate a published manifest and continue claiming that its old hash is valid.

## Execution invariants

- Recheck the request under a database lock and require `approved_for_execution`.
- Require the exact approved retention-policy version and a one-time execution correlation ID.
- Revoke sessions and provider credentials before removing other eligible data. The erasure deletes wearable tokens with the other rows; once it has committed, each live WHOOP grant is revoked at WHOOP, best effort, and a `device_connection.provider_revoked` audit event records `revoked` or `not_revoked` per connection (`local_only` for Apple, where deleting the token hash is the revocation). A `not_revoked` grant can no longer be used by this service because its tokens are deleted; the participant can also remove the app from their WHOOP account.
- Remove private objects with path-safe storage operations and verify absence.
- Delete or irreversibly pseudonymize eligible database fields in dependency order.
- Preserve only records covered by the approved exception; minimize retained content and record the basis without copying health values into audit metadata.
- Record counts, category outcomes, policy version and verification result in the deletion-request audit history.
- Make retries safe; a repeated correlation ID must return the original outcome rather than perform a second mutation.
- Account for backup expiry separately. Backups hold Device Connection rows with tokens sealed by `WEARABLE_TOKEN_KEY`, which is not in the backup. Nothing in `backup:restore` re-applies erasures executed after the backup was taken, for wearables or any other data. For WHOOP the exposure is small: the erasure revoked the grant at WHOOP, and WHOOP rotates the refresh token on every 6-hourly poll, so a restored token is usually already spent. After a restore, re-run each erasure executed since the backup before starting the worker. Do not rewrite immutable encrypted backups; record the maximum residual lifetime and prevent ordinary restoration from reactivating erased identities.

## Verification and closeout

An independent operator verifies that sign-in fails, direct identity is no longer retrievable, private objects are absent, participant/export endpoints deny access, retained records match the approved exception, and published/audit integrity remains valid. Only then may the request be marked executed. Any mismatch remains an incident and the request stays incomplete.
