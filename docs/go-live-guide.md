# Go-live guide: from this repo to friends using it

This guide takes Health Leaderboard from a working local app to a live site that the admin runs for their friends. It covers deploying the app, signing off the launch gates, handing it over to the admin, and running it day to day.

Deploying on Render instead of a VPS? Follow `docs/render-brevo-guide.md` instead: it covers the whole go-live on Render.

Deploying on Oracle Cloud's free tier? Follow `docs/oracle-cloud-guide.md`. It covers the Oracle account, network, firewall and backups in full, and points back here for the steps that are the same.

Deploying on Google Cloud (Compute Engine, e.g. on the free trial)? Follow `docs/google-cloud-guide.md`. It covers the Google project, firewall, VM, backups to Cloud Storage and what to do before the trial ends.

`docs/deployment-runbook.md` stays the reference for the backup and restore internals, the health probes and incident handling. This guide is the order to do things in.

**What you end up with:** one small Linux server (a VPS) running PostgreSQL in Docker with TLS (encrypted connections), the app and its background job worker under systemd, and Caddy in front serving HTTPS on your domain. Friends join by invitation only, because public sign-up is off.

---

## 0. Status of the code (checked 2026-11-27)

| Check | Result |
|---|---|
| Typecheck, lint | Clean |
| Unit tests | 504 passed, 0 failed |
| Database integration tests | 57 passed, 0 failed, against a real PostgreSQL 18 |
| Playwright crawl | 200 signed-in pages load; 20/20 offline flow checks pass |
| Live email delivery | **Not yet tested**: only Mailpit (the local email catcher) so far |
| Production deployment | **Not yet done**: this guide |

To re-run the integration tests, point them at a throwaway database. Their default is your dev database.

```
DATABASE_URL=postgresql://health_app:local_app_only@localhost:5432/health_app_itest \
MIGRATION_DATABASE_URL=postgresql://health_migrator:local_migrator_only@localhost:5432/health_app_itest \
pnpm test:integration
```

---

## 1. Before you start

**Accounts and things to buy**
- [ ] A VPS: Ubuntu 24.04, **at least 2 GB RAM** (the app is built on the server), 20 GB disk, with the host's disk encryption turned on, or written confirmation from the host that disks are encrypted at rest.
- [ ] A domain or subdomain, e.g. `leaderboard.example.com`.
- [ ] An SMTP provider with a free tier (Brevo, Mailjet, Resend, Postmark…). Verify your sending domain (SPF/DKIM), or invites will land in spam.
- [ ] A GPG key pair for encrypted backups. Keep the private key **off** the server.

**Decisions only the owner or stakeholder can make.** Get answers before Monday.
- [ ] **Scoring weights.** The scoring PDF says HbA1c 20 / body fat 10, but the Brief and the code use 15/15. If there's no answer, ship 15/15 and say so in the handover.
- [ ] **VO₂ target for men aged 50–59.** The PDF says 36.41, but the code's table says 43.4.
- [ ] **The privacy note** participants agree to on joining, and its version label (`PRIVACY_NOTICE_VERSION`).
- [ ] **Self-attesting the launch gates** (section 6). This is a deliberate sign-off by the owner, not a formality.

**The code**
- [ ] Decide which branch you deploy (currently `live-standings`), commit everything, and push it.

---

## 2. Prepare the server

Run this as root on the VPS:

```bash
apt update && apt -y upgrade
apt -y install git curl gnupg ufw debian-keyring debian-archive-keyring apt-transport-https

# PostgreSQL 18 client tools from the PostgreSQL apt repo. Ubuntu's own postgresql-client is version 16,
# and its pg_dump refuses to back up a version 18 server, so backups would fail.
apt -y install postgresql-common && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
apt -y install postgresql-client-18

# Firewall: only SSH and web traffic in. The app port (3001) and Postgres stay unreachable.
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable

# Docker
curl -fsSL https://get.docker.com | sh

# Node 22 + pnpm
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt -y install nodejs
corepack enable

# Caddy
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt update && apt -y install caddy

# A dedicated user for the app
useradd --system --create-home --home-dir /opt/health-app --shell /bin/bash healthapp
usermod -aG docker healthapp
mkdir -p /var/lib/health-app/evidence && chown -R healthapp:healthapp /var/lib/health-app && chmod 700 /var/lib/health-app/evidence
```

Point your domain's DNS **A record** at the VPS IP now, because certificates need it to resolve.

---

## 3. Database with TLS

The app refuses to start in production unless the database connection requires TLS. Watch out for one detail: the installed `pg` driver treats `sslmode=require` as `verify-full`, so a self-signed certificate **fails** with `require`. Use `sslmode=verify-full` together with `sslrootcert` pointing at your own certificate. This combination was tested against PostgreSQL 18 with `pg` 8.16.

As `healthapp` (`su - healthapp`):

```bash
cd /opt/health-app
git clone <your repo URL> app && cd app
git checkout <deploy branch>
pnpm install --frozen-lockfile

# Self-signed certificate for "localhost" (the app connects over 127.0.0.1)
mkdir -p /opt/health-app/pg-tls && cd /opt/health-app/pg-tls
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" -keyout server.key -out server.crt
```

Then, as root, give the key to the container's postgres user (uid 70 in the Alpine image):

```bash
chown 70:70 /opt/health-app/pg-tls/server.key && chmod 600 /opt/health-app/pg-tls/server.key
```

Create `/opt/health-app/compose.prod.yml`. This is a separate file from the repo's dev `compose.yml`, and it has no Mailpit:

```yaml
services:
  postgres:
    image: postgres:18-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: health_app
      POSTGRES_USER: health_migrator
      POSTGRES_PASSWORD: ${MIGRATOR_PASSWORD}
    command: ["postgres", "-c", "ssl=on", "-c", "ssl_cert_file=/tls/server.crt", "-c", "ssl_key_file=/tls/server.key"]
    ports: ["127.0.0.1:5432:5432"]
    volumes:
      - health-db:/var/lib/postgresql
      - ./app/docker/postgres/init:/docker-entrypoint-initdb.d:ro
      - ./pg-tls:/tls:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U health_migrator -d health_app"]
      interval: 5s
      retries: 12
volumes:
  health-db:
```

Start it and replace the placeholder passwords. The init script creates `health_app` with a local-only password.

```bash
cd /opt/health-app
export MIGRATOR_PASSWORD="$(openssl rand -hex 24)"; echo "MIGRATOR_PASSWORD=$MIGRATOR_PASSWORD" > .db-secrets
export APP_DB_PASSWORD="$(openssl rand -hex 24)";   echo "APP_DB_PASSWORD=$APP_DB_PASSWORD" >> .db-secrets
chmod 600 .db-secrets
docker compose -f compose.prod.yml --env-file .db-secrets up -d
docker compose -f compose.prod.yml exec postgres psql -U health_migrator -d health_app \
  -c "ALTER ROLE health_app PASSWORD '$APP_DB_PASSWORD';"
```

---

## 4. Production settings

Create `/opt/health-app/app/.env.local` (it's gitignored) and set its permissions to `chmod 600`. Replace every `<…>` placeholder. The angle brackets in `MAIL_FROM` stay; that's normal email-address format.

```bash
NODE_ENV=production
DEPLOYMENT_ENVIRONMENT=production
APP_DATA_MODE=real
PORT=3001
APP_BASE_URL=https://<your domain>
BETTER_AUTH_URL=https://<your domain>
BETTER_AUTH_SECRET=<output of: openssl rand -base64 48>

# Keep the quotes: this file is also loaded by the shell (`. ./.env.local`), where & and < would break it.
DATABASE_URL="postgresql://health_app:<APP_DB_PASSWORD>@localhost:5432/health_app?sslmode=verify-full&sslrootcert=/opt/health-app/pg-tls/server.crt"
MIGRATION_DATABASE_URL="postgresql://health_migrator:<MIGRATOR_PASSWORD>@localhost:5432/health_app?sslmode=verify-full&sslrootcert=/opt/health-app/pg-tls/server.crt"

SMTP_HOST=<provider host>
# Port 587 uses STARTTLS (SMTP_SECURE=false); port 465 needs SMTP_SECURE=true
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<provider user>
SMTP_PASSWORD="<provider password>"
MAIL_FROM="Health Leaderboard <leaderboard@your-verified-domain>"

PRIVACY_NOTICE_VERSION=<e.g. v1-2026-11>
PRIVATE_STORAGE_ROOT=/var/lib/health-app/evidence
UPLOAD_MAX_BYTES=10485760
LOG_LEVEL=info
OWNER_TIME_ZONE=Europe/London

# Launch gates: leave false for now, set them in section 6
TRUSTED_PROXY_CONFIGURED=false
TRANSPORT_SECURITY_VERIFIED=false
STORAGE_ENCRYPTION_VERIFIED=false
BACKUP_RESTORE_VERIFIED=false
LEGAL_READINESS_VERIFIED=false
PRIVACY_NOTICE_APPROVED=false
RETENTION_POLICY_VERIFIED=false
RETENTION_POLICY_VERSION=
PROCESSOR_AGREEMENTS_VERIFIED=false
OPERATIONAL_OWNERS_VERIFIED=false
INCIDENT_RESPONSE_VERIFIED=false
CLINICAL_REVIEW_VERIFIED=false
LIVE_PARITY_VERIFIED=false
POLICY_APPROVALS_VERIFIED=false
OFFICIAL_ACTIVATION_ENABLED=false
```

The app **won't start** in production until the gates are set (section 6). That's by design. Run the database migrations and create the owner first, because neither step needs the web app.

```bash
cd /opt/health-app/app
set -a; . ./.env.local; set +a
pnpm db:migrate
GROUP_NAME="<group name>" OWNER_NAME="<admin's name>" OWNER_EMAIL=<admin's email> \
OWNER_PASSWORD='<12+ characters>' pnpm owner:bootstrap
```

The owner account gets every role. The script refuses to run a second time once a group exists.

---

## 5. Run the app (web + worker) and HTTPS

**Use `pnpm local` (`scripts/local.mjs`), not the Dockerfile.** The Docker image only runs the web server. The **background worker**, which sends every email (invites, verification, password resets), runs calculations and publishes the daily live standings, isn't in the image. `pnpm local` migrates, builds when the commit changes, and supervises both processes. It prints a Mailpit URL when it starts; ignore that, because production email goes out through your SMTP provider.

`/etc/systemd/system/health-app.service`:

```ini
[Unit]
Description=Health Leaderboard (web + worker)
After=docker.service network-online.target
Requires=docker.service

[Service]
User=healthapp
WorkingDirectory=/opt/health-app/app
ExecStart=/usr/bin/node scripts/local.mjs
Restart=always
RestartSec=5
TimeoutStartSec=900

[Install]
WantedBy=multi-user.target
```

`/etc/caddy/Caddyfile`:

```
<your domain> {
	request_body {
		max_size 12MB
	}
	reverse_proxy localhost:3001
}
```

Caddy gets the HTTPS certificate automatically, redirects HTTP to HTTPS, and replaces any `X-Forwarded-*` headers a client sends with its own. That's what `TRUSTED_PROXY_CONFIGURED` attests to.

```bash
systemctl reload caddy
systemctl daemon-reload && systemctl enable health-app
# Don't start it yet: do section 6 first, or it will fail the gate check.
```

---

## 6. Sign off the launch gates

Under ADR 0002, the owner **self-attests** each gate for this private, friends-only project. The reason for each flag is in `docs/policy-register.md`. Only flip a flag once the thing it describes is actually true. Write down who signed it off, when, and the evidence (the runbook's "Evidence record" section says what to keep).

| Flag | Set it when |
|---|---|
| `TRUSTED_PROXY_CONFIGURED` | Caddy is configured (section 5) |
| `TRANSPORT_SECURITY_VERIFIED` | `https://<domain>` loads with a valid certificate, and the database URLs use `verify-full` |
| `STORAGE_ENCRYPTION_VERIFIED` | You've confirmed the VPS host encrypts disks at rest |
| `LEGAL_READINESS_VERIFIED`, `OPERATIONAL_OWNERS_VERIFIED`, `INCIDENT_RESPONSE_VERIFIED`, `PROCESSOR_AGREEMENTS_VERIFIED` | The owner accepts the basis in the policy register |
| `PRIVACY_NOTICE_APPROVED` | The owner has approved the note shown on joining |
| `RETENTION_POLICY_VERIFIED` + `RETENTION_POLICY_VERSION=<e.g. v1>` | The owner accepts "kept for the life of the competition; erasure on request in the app" |
| `BACKUP_RESTORE_VERIFIED` | The restore drill below has succeeded |
| `CLINICAL_REVIEW_VERIFIED`, `LIVE_PARITY_VERIFIED`, `POLICY_APPROVALS_VERIFIED` | The owner accepts the Brief's targets and the scoring policies as one batch |
| `OFFICIAL_ACTIVATION_ENABLED` | All of the above are done. **Without this, official seasons can't be calculated or published, and friends see no rankings.** |

**Restore drill.** Do this once before `BACKUP_RESTORE_VERIFIED=true`, on an empty database, before any real data exists.

```bash
# as root: a separate staging database to restore into
docker compose -f /opt/health-app/compose.prod.yml exec postgres psql -U health_migrator -d health_app -c "CREATE DATABASE health_restore;"

# as healthapp, in /opt/health-app/app, with .env.local loaded
gpg --import backup-public-key.asc
mkdir -p /opt/health-app/backups
BACKUP_GPG_RECIPIENT='<key email>' pnpm backup:create /opt/health-app/backups/drill.tar.gpg
pnpm backup:verify /opt/health-app/backups/drill.tar.gpg
RESTORE_TARGET=staging RESTORE_CONFIRM=RESTORE_STAGING_DATABASE_AND_PRIVATE_STORAGE \
TARGET_DATABASE_URL='postgresql://health_migrator:<MIGRATOR_PASSWORD>@localhost:5432/health_restore?sslmode=verify-full&sslrootcert=/opt/health-app/pg-tls/server.crt' \
TARGET_PRIVATE_STORAGE_ROOT=/opt/health-app/restore-drill-evidence \
pnpm backup:restore:staging /opt/health-app/backups/drill.tar.gpg
```

Verification needs the private key, so do the decrypt steps wherever that key lives. Then record the drill and drop `health_restore`.

**Check, then start:**

```bash
set -a; . ./.env.local; set +a
pnpm launch:audit        # must exit 0
sudo systemctl start health-app
curl -s https://<your domain>/api/health/ready   # {"status":"ready",...}
journalctl -u health-app -f                       # the web and worker logs
```

---

## 7. Smoke test on the live site (before the handover)

Do this from a phone on mobile data, not your Wi-Fi.

- [ ] Sign in as the owner and complete the welcome steps (privacy note, date of birth/sex/height).
- [ ] **Admin → Members → Issue invite** to a second email address you control. **Check that the email actually arrives** (look in spam too). This is the most likely thing to break.
- [ ] Accept the invite, verify the email address, finish the welcome steps, and enter a measurement with an evidence photo.
- [ ] Request a password reset and confirm that email arrives.
- [ ] Install the PWA from the dashboard card on the phone.
- [ ] Remove the test participant afterwards (Admin → Members → Remove).

---

## 8. Handover: the admin's guide

**Inviting friends.** Go to **Admin → Members → Issue invite** and enter the friend's email. They get a link, set a password, verify their email, and go through the welcome steps. Invites can be revoked until they're accepted.

**Starting a season**
1. **Admin → Seasons → Configurations**: the form is pre-filled with the agreed defaults (six markers, 70/30 Health/Improvement split, evidence rules, scoring windows). Use **Save as draft**, then **Approve & freeze**. A frozen configuration can't be edited, so check it first.
2. **New season**: pick the frozen configuration and the dates (90 days by default, with a 14-day baseline window at the start), then **Create season**.
3. **Build the roster.** Nobody competes automatically (ADR 0005). In the season's **Roster** section, use **Add everyone** or add members one by one. Each friend gets a notice on their home screen and answers **Accept** or **Decline**. Only those who accept are scored and shown on the boards. Wait for the acceptances before you **Activate**; anyone still awaiting a reply, or who declined, can accept any time until the season ends (late acceptances follow the late-joiner rule). People who join mid-season are never added for you: add them to the roster yourself. A friend who leaves a season can only be put back by you.
4. Friends enter their baseline measurements in the first 14 days. Anyone without a scoring profile when the baseline window closes stays **Unranked** for that season.

**During the season.** The live standings are recalculated and published **automatically every day** by the worker (ADR 0004). Each marker is scored from a rolling window (14 days, or 90 days for HbA1c and lab or treadmill VO₂). Old readings expire, and participants are warned before that happens. The admin can also **Queue calculation → Publish** to update the standings on demand, and **Unpublish** a bad publication. The final standings are simply the live standings on the season's last day. Use **End season** to close it.

**Reviewing evidence.** **Review → Evidence** lists only the submissions that were flagged (review by exception, ADR 0001). Disputes are under **Admin → Disputes**.

**Privacy.** By default, friends see each other's scores and ranks only, not their health values. Each participant can export their data or ask for erasure (**Admin → Data rights**).

## 9. Handover: what to tell friends

> You'll get an invite email from Health Leaderboard. Open it, set a password and confirm your email. Then fill in the welcome steps (privacy note, date of birth, sex, height). When I add you to a season, your home screen asks whether you want to compete: tap **Accept** to be on the board. You can add the others as friends from their pages and see your friends under the people icon at the top. In the first two weeks, enter your baseline readings: HbA1c, body fat, waist, resting heart rate, sleep and VO₂ max (a lab or treadmill test counts on its own; a wearable estimate needs 3 readings). Attach a photo of the report or screen where you can. Keep logging through the season; the board updates every day. On a phone, use "Add to home screen" to install it.

---

## 10. Running it day to day

| Task | How |
|---|---|
| **Deploy an update** | `su - healthapp; cd app; git pull`, then `sudo systemctl restart health-app`. It migrates and rebuilds on start. Wait for `/api/health/ready`. |
| **Logs** | `journalctl -u health-app` (the worker deliberately never logs email contents or secrets) |
| **Nightly backup** | Add a cron job for `healthapp`: load `.env.local`, then `pnpm backup:create /opt/health-app/backups/$(date +\%F).tar.gpg`. Copy the files off the server weekly. Run `backup:verify` on a copy now and then. |
| **Health check** | `GET /api/health/ready`, e.g. with a free uptime monitor |
| **Something goes wrong** | Follow "Incident and rollback" in `docs/deployment-runbook.md`: set `OFFICIAL_ACTIVATION_ENABLED=false`, restart, rotate credentials, and tell participants directly. Never roll the database backwards. |
| **Database password or secret rotation** | Change it in Postgres (`ALTER ROLE`) and in `.env.local`, then restart |

## 11. Known gaps (be upfront with stakeholders)

- **Too many expiry warnings (fix before friends start).** The warning's deduplication key includes the expiry date (`src/domain/scheduling/whats-due.ts`), and each new reading moves that date, so someone who logs daily gets a new warning and email almost every day. The pretend season produced 688 warnings for 30 people in 10 days. See `docs/implementation-summary.md` section 6.
- **The Docker image has no worker.** Deploy with `pnpm local` as described above. Containerising the worker would be a follow-up.
- **Live email delivery is unproven** until the smoke test in section 7.
- **Two scoring questions are open** (weights 20/10 vs 15/15, and the VO₂ target for men aged 50–59). Whatever ships, say so in the handover.
- **Untriaged issues:** bug-hunt #21, simulation-run-testing #01 and #05. Their briefs are under `.scratch/`.
- **GitHub Actions doesn't run** on this repo. Before every deploy, run `pnpm typecheck && pnpm lint && pnpm test`, plus the integration suite from section 0.
