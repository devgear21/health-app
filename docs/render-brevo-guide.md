# Go-live on Render, with Brevo for email

The complete path from this repo to friends using the live site, with everything hosted on Render. (`docs/go-live-guide.md` is the alternative for running your own VPS.)

**What you end up with**, all created by the Blueprint in `render.yaml`:
- **Render Postgres** (`health-db`), reachable only from inside Render.
- **One web service** (`health-leaderboard`) running both the web app and the background job worker through `scripts/render-start.mjs`. The worker sends every email (invites, verification, password resets), runs calculations and publishes the daily standings.
- **A 1 GB persistent disk** at `/var/data` for evidence photos.
- HTTPS on `https://<name>.onrender.com`, or on your own domain.
- **Brevo** sending the email.

**Rough monthly cost:** web service Starter (~$7) + disk (~$0.25) + Postgres Basic (~$6), so about $13. Brevo's free plan (300 emails/day) is enough.

**Why not Render's free tier**

| Free-tier limit | What it breaks |
|---|---|
| Outbound SMTP (ports 25/465/587) is blocked | No emails at all |
| The service sleeps after 15 minutes idle | The worker stops: emails queue and the standings don't publish |
| No persistent disk | Evidence photos are lost on every deploy |
| Free Postgres expires after 30 days | You lose the database |

---

## 1. Before you start

- [ ] A **Render** account, connected to GitHub with access to the repo.
- [ ] A **domain you own**. Brevo needs one to send from, and you can also use it for the site, e.g. `leaderboard.yourdomain.com`.
- [ ] A **Brevo** account (part 2).
- [ ] The owner's decisions from `docs/go-live-guide.md` section 1: the scoring weights, the VO₂ target, the privacy note and its version label, and willingness to sign off the launch gates.
- [ ] **The code on GitHub.** Commit your work, including `render.yaml` and `scripts/render-*`, and push the branch you'll deploy. The Blueprint deploys the repo's **default branch** unless you choose another branch when you create it. Before pushing, run the local checks (GitHub Actions doesn't run on this repo): `pnpm typecheck && pnpm lint && pnpm test`, plus the integration suite from the go-live guide's section 0.

---

## 2. Brevo (start first: DNS can take a while)

1. Sign up at brevo.com on the free plan.
2. Add your domain: **Settings → Senders, Domains & Dedicated IPs → Domains → Add a domain**.
3. Add the DNS records Brevo shows at your registrar: the **Brevo code** (TXT), **DKIM** and **DMARC** (TXT on `_dmarc`). Then click **Authenticate**. If you already have an SPF record, add `include:spf.brevo.com` to it instead of creating a second SPF record.
   Skip this and invites get rejected or go to spam. Never send from a `@gmail.com` address.
4. Add a sender at **Senders → Add a sender**, e.g. `Health Leaderboard <leaderboard@yourdomain.com>`. It must be on the domain you just authenticated.
5. Get the SMTP credentials at **Settings → SMTP & API → SMTP**:
   - **Login**: shown on that page, and looks like `xxxx@smtp-brevo.com`. It is *not* your account email.
   - **Generate a new SMTP key** and copy it. Use an *SMTP key*, not an API key.
6. A new account may show transactional email as "under review". Fill in the form Brevo asks for; sending fails until it's approved.

**Optional: test from your PC first.** Put these settings into `.env.local`, keeping `DEPLOYMENT_ENVIRONMENT=local`, run `pnpm local` and invite a second address of yours. Brevo's **Transactional → Logs** shows whether each email was delivered.

```
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<login>
SMTP_PASSWORD="<SMTP key>"
MAIL_FROM="Health Leaderboard <leaderboard@yourdomain.com>"
```

---

## 3. Create everything from the Blueprint

In Render: **New → Blueprint** → pick the repo (and branch) → Render reads `render.yaml` and lists the database, web service and disk.

It then asks for the values marked `sync: false`:

| Value | Enter |
|---|---|
| `APP_BASE_URL`, `BETTER_AUTH_URL` | `https://health-leaderboard.onrender.com`. Render may add a suffix if the name is taken; you can correct both after creation (step 5). If you'll use your own domain, see step 6. |
| `SMTP_USER`, `SMTP_PASSWORD` | Brevo SMTP login and SMTP key |
| `MAIL_FROM` | `Health Leaderboard <leaderboard@yourdomain.com>`. No quotes are needed in Render. |
| `PRIVACY_NOTICE_VERSION` | e.g. `v1-2026-12` |
| `RETENTION_POLICY_VERSION` | e.g. `v1` |
| The `*_VERIFIED` / `*_APPROVED` gates and `OFFICIAL_ACTIVATION_ENABLED` | See the table below |

**Launch gates.** Under ADR 0002 the owner self-attests each one. Enter `true` only when it's actually true, and write down who signed it off, when, and on what evidence. The reasons are in `docs/policy-register.md`. The app **won't start** while any gate it needs is `false`; that's deliberate.

| Gate | On Render, true when |
|---|---|
| `TRUSTED_PROXY_CONFIGURED`, `TRANSPORT_SECURITY_VERIFIED` | Already `true` in `render.yaml`: Render's proxy always sits in front, the site is HTTPS-only, and the database connection requires TLS |
| `STORAGE_ENCRYPTION_VERIFIED` | You've read Render's security page confirming that disks and databases are encrypted at rest |
| `BACKUP_RESTORE_VERIFIED` | The restore drill in step 4 has worked. **Enter `false` for now.** |
| `LEGAL_READINESS_VERIFIED`, `OPERATIONAL_OWNERS_VERIFIED`, `INCIDENT_RESPONSE_VERIFIED`, `PROCESSOR_AGREEMENTS_VERIFIED` | The owner accepts the basis in the policy register. Add **Render** and **Brevo** as processors there. |
| `PRIVACY_NOTICE_APPROVED` | The owner has approved the privacy note shown on joining |
| `RETENTION_POLICY_VERIFIED` | The owner accepts "kept for the life of the competition; erasure on request in the app" |
| `CLINICAL_REVIEW_VERIFIED`, `LIVE_PARITY_VERIFIED`, `POLICY_APPROVALS_VERIFIED` | The owner accepts the Brief's targets and the scoring policies |
| `OFFICIAL_ACTIVATION_ENABLED` | All of the above. Without it, official seasons can't be calculated or published, so friends see no rankings. |

Click **Apply**. The database is created first. The web service's first deploy then **fails on purpose** with `BACKUP_RESTORE_VERIFIED must be verified in production`, because you haven't done the drill yet. Any other error in the log names the setting that's wrong.

---

## 4. Restore drill (empty database, before any real data)

1. **Database:** in `health-db` → **Recovery**, restore to a point a few minutes ago. This creates a *new* database. Open its **Shell/psql** (or *Connect* → PSQL command) and check that it connects, then delete the restored copy. Paid Postgres keeps automatic backups with point-in-time recovery.
2. **Evidence disk:** Render snapshots disks daily, and you can restore a snapshot from the service's **Disks** section. You can only drill this after the service has run for a day. Do it then, before friends upload anything, and note it in the evidence record.

Then set `BACKUP_RESTORE_VERIFIED=true` under the web service's **Environment** and **Save and deploy**.

(The repo's `pnpm backup:create` needs `gpg` and `pg_dump`, which Render's Node runtime may not have. Render's built-in backups replace it here.)

---

## 5. First successful deploy

Watch the service's **Logs**: build → `drizzle-kit migrate` → Next.js starts → the worker starts. Then:

```
https://<your address>/api/health/ready   →  {"status":"ready",...}
```

If Render gave the service a different address from the one you entered, update `APP_BASE_URL` and `BETTER_AUTH_URL` to match and redeploy. **Invite links use `APP_BASE_URL`.**

**Create the owner.** Open the service's **Shell** tab:

```bash
. scripts/render-env.sh
pnpm launch:audit        # must exit 0
GROUP_NAME="<group name>" OWNER_NAME="<admin's name>" OWNER_EMAIL=<admin's email> \
OWNER_PASSWORD='<12+ characters>' pnpm owner:bootstrap
```

`render-env.sh` sets the database settings for one-off commands. The owner gets every role. The script refuses to run a second time once a group exists.

---

## 6. Your own domain (optional, do it before inviting anyone)

In the web service, go to **Settings → Custom Domains → Add**, e.g. `leaderboard.yourdomain.com`. Add the CNAME it shows at your registrar and wait for the certificate. Then set `APP_BASE_URL` and `BETTER_AUTH_URL` to `https://leaderboard.yourdomain.com` and **Save and deploy**.

---

## 7. Smoke test on the live site

Do this from a phone on mobile data:

- [ ] Sign in as the owner and complete the welcome steps (privacy note, date of birth/sex/height).
- [ ] **Admin → Members → Issue invite** to a second address you control. **Confirm the email arrives** (check spam), and check Brevo's **Transactional → Logs**.
- [ ] Accept the invite, verify the email address, do the welcome steps, and enter a measurement with an evidence photo.
- [ ] **Redeploy the service** (Manual Deploy), then confirm the photo still opens. This proves the disk is working.
- [ ] Request a password reset and confirm that email arrives.
- [ ] Install the PWA on the phone from the dashboard card.
- [ ] Remove the test participant (Admin → Members → Remove).

---

## 8. Handover

What the admin does (inviting friends, starting a season, reviewing evidence, privacy) and the message to send friends are the same on any host: see `docs/go-live-guide.md` sections 8 and 9.

---

## 9. Day to day

| Task | How |
|---|---|
| **Deploy an update** | Run the local checks, then push to the deploy branch. Render rebuilds, migrates on start, and restarts. Because of the disk, expect about a minute of downtime per deploy (no zero-downtime deploys). |
| **Logs** | Service → **Logs**. The web and worker logs are interleaved; the worker never logs email contents or secrets. |
| **Change a setting** | **Environment** → edit → **Save and deploy** |
| **Run a one-off command** | **Shell** → `. scripts/render-env.sh` → the command |
| **Uptime monitor** | Point a free monitor at `/api/health/ready` |
| **Backups** | Automatic: Postgres point-in-time recovery plus daily disk snapshots. Re-drill a restore now and then. |
| **Something goes wrong** | Set `OFFICIAL_ACTIVATION_ENABLED=false` and save (or **Suspend** the service), rotate credentials (Brevo SMTP key, `BETTER_AUTH_SECRET`), and tell participants directly. Never roll the database backwards. See "Incident and rollback" in `docs/deployment-runbook.md`. |
| **Email quota** | Brevo free allows 300/day; usage is on the Brevo dashboard. See "Known gaps" in the go-live guide about expiry-warning volume. |

---

## 10. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Deploy fails: `<FLAG> must be verified in production` / `is required before ...` | That gate is still `false` (step 3) |
| Worker log: `ETIMEDOUT` to smtp-relay.brevo.com | Service is on the Free plan. Otherwise try `SMTP_PORT=2525`. |
| `535 Authentication failed` | Account email or API key used. Use the SMTP login and SMTP key. |
| Email "sent" but never arrives | Check Brevo **Transactional → Logs**: domain not authenticated, `MAIL_FROM` not a verified sender, or account still under review. Check spam. |
| `The server does not support SSL connections` | Render's internal network refused TLS. Set `DATABASE_URL` and `MIGRATION_DATABASE_URL` explicitly to the database's **External** URL with `?sslmode=require&uselibpqcompat=true`, and allow Render's outbound IPs (service → **Connect → Outbound**) in the database's access control. |
| `self-signed certificate` / `unable to verify` | A hand-set `DATABASE_URL` is missing `uselibpqcompat=true` |
| `drizzle-kit: not found` / `tsx` missing | The build command lost `--prod=false` |
| Evidence photos vanish after a deploy | The disk isn't attached, or `PRIVATE_STORAGE_ROOT` isn't under `/var/data` |
| Sign-in fails with an origin error | `BETTER_AUTH_URL` doesn't match the address in the browser |
| `DATABASE_URL is required` in the Shell | Run `. scripts/render-env.sh` first |
