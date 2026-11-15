# Policy and approval register

This is a private competition among invited friends with no public launch. The owner approves the brief's default policies as one batch and self-attests the launch gates (docs/adr/0002). Any wider release must revisit every row below instead of inheriting these approvals.

## Scoring policies

Approved by the owner as one batch. In the app, the owner records this by pressing **Approve** on the season's draft configuration before freezing it.

| Policy | Approved value | Notes |
|---|---|---|
| Progress formula | Protected gap, D=20 | (current − baseline) / max(100 − baseline, 20) × 100 |
| Maintenance | 25 points; healthy band minimum 80 on every marker | |
| Marker set | Six markers, weights 25/20/15/15/15/10 | |
| Overall split | 70% Health / 30% Improvement | |
| Sleep | Duration plus 80/20 consistency (`sleepMode: combined`) | 10 nights within 14 days |
| Evidence | Strict rules kept, plus a single lab or FRIEND treadmill test counts for VO₂ max | Review by exception (docs/adr/0001) |
| Eligibility | At least `minimumMarkers` (5) of the active markers, including every `requiredMarkers` entry (VO₂ max); missing weights are shared across covered markers | Configurations without these settings still need every active marker |
| Season | 90 days, 14-day baseline and endpoint windows | |
| Late entry | Unranked unless the scoring profile exists when the baseline window closes | |
| Privacy | Peers see score and rank only by default | Participants agree to a short privacy note on joining |
| Reference context | Brief's targets (`referenceVersion: brief-v1`); unsupported ages stay out of scope | |
| Consent | Withdrawing health-data consent makes the participant Unranked from the next calculation | |

## Launch gates

Each flag is set to `true` in the production environment by the owner. Infrastructure flags are set only once step 8 (deployment) has actually done the thing they describe.

| Flag | Owner's basis for attesting it | Set when |
|---|---|---|
| `LEGAL_READINESS_VERIFIED` | Private, non-commercial group of friends; no public offering | Deploy |
| `PRIVACY_NOTICE_APPROVED` | Owner wrote and approved the privacy note shown on joining (`PRIVACY_NOTICE_VERSION`) | Deploy |
| `RETENTION_POLICY_VERIFIED` + `RETENTION_POLICY_VERSION` | Data is kept for the life of the competition; participants can request erasure in the app | Deploy |
| `PROCESSOR_AGREEMENTS_VERIFIED` | Only the VPS host and the SMTP provider process data, under their standard terms | Deploy |
| `OPERATIONAL_OWNERS_VERIFIED` | The owner runs the service | Deploy |
| `INCIDENT_RESPONSE_VERIFIED` | Owner tells participants directly if something goes wrong | Deploy |
| `TRUSTED_PROXY_CONFIGURED` | Caddy sets the forwarding headers | After Caddy is configured |
| `TRANSPORT_SECURITY_VERIFIED` | Caddy serves HTTPS; database traffic stays on the private Docker network | After HTTPS works |
| `STORAGE_ENCRYPTION_VERIFIED` | VPS disk encryption from the host | After checking the host's settings |
| `BACKUP_RESTORE_VERIFIED` | One successful `pnpm backup:create` then `backup:restore:staging` | After the restore drill |
| `CLINICAL_REVIEW_VERIFIED` | Fun competition, not medical advice; targets come from the brief | Deploy |
| `LIVE_PARITY_VERIFIED` | Scoring matches the brief's worked examples (parity tests) | Deploy |
| `POLICY_APPROVALS_VERIFIED` | Scoring policies above approved as one batch | Deploy |
| `OFFICIAL_ACTIVATION_ENABLED` | Seasons run in Official mode | Last, once everything above is `true` |

Run `pnpm launch:audit` with the production environment afterwards; every gate should report `verified`.
