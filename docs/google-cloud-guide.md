# Go-live on Google Cloud (Compute Engine)

The complete path from a Google Cloud free-trial account to friends using the live site. It uses the same setup as `docs/go-live-guide.md` (one Linux server running PostgreSQL in Docker, the app and its worker under systemd, and Caddy for HTTPS), on a Compute Engine virtual machine. Google-specific steps are written out in full here. Steps that are exactly the same as the VPS guide point to the relevant section of that guide.

**What you end up with**
- One **e2-medium** virtual machine (2 shared vCPUs, 4 GB RAM, 30 GB disk) running Ubuntu 24.04, in London (`europe-west2`).
- A **static** public IP address, so your DNS record never breaks.
- PostgreSQL 18 in Docker, reachable only from the machine itself, over TLS.
- The web app and the background worker under systemd. The worker sends every email, runs calculations and publishes the daily standings.
- Caddy serving HTTPS on your domain, with a certificate it renews itself.
- Nightly encrypted backups, copied off the machine into a Cloud Storage bucket that the server can write to but not read or delete from.
- Email sent through **Brevo**.

**Why a VM and not Cloud Run or App Engine:** they shut instances down when idle (which stops the worker) and have no disk that lasts (so evidence photos would be lost). A VM has neither problem, and the app runs on it unchanged.

**Cost:** roughly **$35–40 a month** at London prices (VM about $30, static IP about $4, disk about $4). The free trial's credit covers this. Check exact figures in the Google Cloud pricing calculator, because prices change.

> ⚠️ **The free trial ends.** When it does, Google stops your resources unless you've upgraded to a paid account. Your friends' site goes down, and if you don't act, the VM and its disk (the database and photos) are eventually deleted. **Decide what happens after the trial before friends start using it.** Part 12 lists the options. Put the trial end date (Billing → Overview) in your calendar now, with a reminder a week before.

**What's different from the VPS guide**

| Topic | VPS guide | Google Cloud |
|---|---|---|
| Firewall | `ufw` | A Google **VPC firewall rule** (part 3) **plus** `ufw` on the machine, exactly as in the VPS guide |
| CPU architecture | Usually x86 | x86 (amd64) |
| Login | `root` over SSH | Your own user with `sudo`, through the **SSH** button in the console (or `gcloud compute ssh`) |
| Disk encryption evidence | Ask the host | Google encrypts all disks at rest by default (part 4) |
| Off-server backups | Copy them somewhere yourself | A Cloud Storage bucket, written to by a service account that can only create files (part 10) |
| Extra risks | None | The trial ending (part 12) |

---

## 1. Before you start

Do these in parallel. Brevo's DNS changes are the slowest part, so start them first.

- [ ] **A domain you own**, e.g. `leaderboard.yourdomain.com`. Brevo needs it to send from, and Caddy needs it for the HTTPS certificate. (No domain yet? See the tip at the end of part 5.)
- [ ] **A Brevo account with an authenticated domain and an SMTP key.** Follow part 2 of `docs/render-brevo-guide.md`. That part isn't specific to Render.
- [ ] **A GPG key pair for backups.** Keep the private key **off** the server, for example on your PC. You'll upload only the public key.
- [ ] **The owner's decisions** from `docs/go-live-guide.md` section 1: the scoring weights, the VO₂ target, the privacy note and its version label, and willingness to sign off the launch gates.
- [ ] **The code committed and pushed.** The server gets the code from GitHub with `git clone`, so anything that isn't pushed doesn't get deployed. Commit everything on the branch you'll deploy (currently `live-standings`) and push it. GitHub Actions doesn't run on this repo, so run the checks locally first: `pnpm typecheck && pnpm lint && pnpm test`, plus the integration suite from section 0 of the go-live guide.
- [ ] **Your Google Cloud project.** In the console (console.cloud.google.com), note the **Project ID** shown on the dashboard (e.g. `health-app-123456`), not the project name. If you don't have a project yet: top bar → project picker → **New project** → name it `health-app` → Create, then select it.

---

## 2. Account safety first: a budget alert

So you notice if anything costs more than expected:

1. Menu (☰) → **Billing → Budgets & alerts → Create budget**.
2. Name `health-app`, scope: **this project**, amount: `50` (in your currency), monthly.
3. Keep the alert thresholds (50%, 90%, 100%) and make sure they email you. **Finish.**

A budget only sends emails. It doesn't stop anything.

---

## 3. Create the network rule, IP, service account and VM

The fastest way is **Cloud Shell**: the `>_` icon in the console's top bar. It opens a terminal in your browser that's already signed in. Paste these blocks one at a time. Replace `<PROJECT_ID>` with your Project ID.

### 3a. Set the project and turn on the APIs

```bash
gcloud config set project <PROJECT_ID>
gcloud services enable compute.googleapis.com storage.googleapis.com
```

Enabling Compute Engine takes a minute the first time.

### 3b. Firewall: let web traffic in

New projects come with a `default` network that already allows SSH (TCP 22). Add a rule for web traffic, applied only to machines tagged `web`:

```bash
gcloud compute firewall-rules create allow-web \
  --network=default --direction=INGRESS \
  --allow=tcp:80,tcp:443,udp:443 \
  --source-ranges=0.0.0.0/0 --target-tags=web
```

| Port | Why |
|---|---|
| TCP 80 | Caddy's certificate check and the HTTP → HTTPS redirect |
| TCP 443 | HTTPS |
| UDP 443 | HTTP/3 (optional; Caddy uses it when it can) |

Do **not** open 3001 (the app) or 5432 (Postgres). Only Caddy should be reachable from outside.

### 3c. Reserve a static IP

By default a VM's public IP can change when it's stopped. A reserved one doesn't:

```bash
gcloud compute addresses create health-ip --region=europe-west2
gcloud compute addresses describe health-ip --region=europe-west2 --format='value(address)'
```

Write down the IP address it prints.

### 3d. A service account for the VM

The VM runs as a service account. Google's default one has broad Editor access to the whole project, which this server doesn't need. Create one with no permissions; part 10 gives it exactly one (writing backups):

```bash
gcloud iam service-accounts create health-vm --display-name="Health app VM"
```

### 3e. Create the VM

```bash
gcloud compute instances create health-app \
  --zone=europe-west2-a \
  --machine-type=e2-medium \
  --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
  --boot-disk-size=30GB --boot-disk-type=pd-balanced \
  --address=health-ip \
  --tags=web \
  --service-account=health-vm@<PROJECT_ID>.iam.gserviceaccount.com \
  --scopes=cloud-platform
```

- `e2-medium` (4 GB RAM) builds the app comfortably. `e2-small` (2 GB) also works with the swap file from part 6 and costs about half, but builds are slower.
- `--scopes=cloud-platform` looks broad, but it isn't: what the VM can actually do is limited by the service account's permissions, which are none so far.
- If you get **"zone does not have enough resources"**, run the same command with `--zone=europe-west2-b` or `europe-west2-c`.

**Prefer clicking?** The console equivalent is: **VPC network → Firewall → Create firewall rule** (3b), **VPC network → IP addresses → Reserve external static IP address** (3c), **IAM & Admin → Service accounts → Create** (3d), then **Compute Engine → VM instances → Create instance** with the same choices (3e). Under the VM's **Networking**, add the network tag `web` and pick the reserved IP as its external IPv4 address.

---

## 4. Evidence that the disk is encrypted

Google encrypts every disk at rest by default, with Google-managed keys (AES-256).

**For `STORAGE_ENCRYPTION_VERIFIED`:** go to **Compute Engine → Disks → health-app**. The details show **Encryption: Google-managed**. Take a screenshot, and save a link to Google's "Default encryption at rest" documentation. Keep both with your launch evidence (part 8).

---

## 5. Connect, and point your domain at the server

**Connect:** **Compute Engine → VM instances → health-app → SSH**. A terminal opens in your browser, signed in as your own user, which can use `sudo`. Nothing to set up.

(From Cloud Shell or a PC with the gcloud CLI, `gcloud compute ssh health-app --zone=europe-west2-a` does the same.)

**DNS:** at your registrar, create an **A record** for your chosen name (e.g. `leaderboard`) pointing at the static IP from part 3c. Do it now, because Caddy can only get its certificate once the name resolves. Check from your PC with `nslookup leaderboard.yourdomain.com`.

> **No domain yet?** To get the site up today, you can use `<ip-with-dashes>.sslip.io` as the domain, e.g. `34-89-1-2.sslip.io` for IP `34.89.1.2`. It resolves to your IP with no setup, and Caddy can get a real certificate for it. You'll still need a real domain for Brevo to send from. Switching later means changing `APP_BASE_URL`, `BETTER_AUTH_URL` and the Caddyfile, then restarting.

---

## 6. Prepare the server

Run everything as root (`sudo -i`).

### 6a. Swap space (a safety net for the build)

Building the app is the most memory-hungry thing the server does. A swap file stops a build from crashing if memory runs short:

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
free -h   # Swap: 2.0Gi
```

Use `4G` instead of `2G` on an `e2-small`.

### 6b. Packages, firewall, Docker, Node, Caddy, the app user

Run **section 2 of `docs/go-live-guide.md`** exactly as written. On Google Cloud the `ufw` step is safe: it allows SSH before turning the firewall on, and the browser SSH button connects on port 22 like any SSH client. (Ubuntu's built-in firewall is a second layer behind the Google firewall rule from part 3b.)

Then check:

```bash
pg_dump --version   # 18.x
node --version      # v22.x
docker --version
caddy version
ufw status          # 22, 80 and 443 allowed
```

Ubuntu installs security updates automatically (`unattended-upgrades` is on by default). Leave it on.

---

## 7. Get the code, database and settings in place

### 7a. Let the server read a private GitHub repo

Skip this if the repo is public. Otherwise, give the server a read-only **deploy key**:

```bash
sudo -iu healthapp
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N "" -C "health-app-server"
cat ~/.ssh/id_ed25519.pub
```

On GitHub: the repo → **Settings → Deploy keys → Add deploy key**. Paste the key, leave **Allow write access** unticked, and save. Then test it:

```bash
ssh -T git@github.com   # answer yes; it should greet you with the repo name
```

Clone with the SSH URL (`git@github.com:<owner>/<repo>.git`) in the next step.

### 7b. Database with TLS

Follow **section 3 of `docs/go-live-guide.md`** exactly, as `healthapp`. It clones the repo into `/opt/health-app/app`, creates the self-signed certificate, writes `compose.prod.yml` and starts PostgreSQL.

The one step there that says "as root" (`chown 70:70 …`): type `exit` to get back to your own user and run it with `sudo`, then `sudo -iu healthapp` again.

Check it's running:

```bash
docker compose -f /opt/health-app/compose.prod.yml ps   # postgres should be "healthy"
```

### 7c. Production settings, migrations and the owner account

Follow **section 4 of `docs/go-live-guide.md`**. For the email settings, use Brevo's values:

```bash
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<Brevo SMTP login, like xxxx@smtp-brevo.com>
SMTP_PASSWORD="<Brevo SMTP key>"
MAIL_FROM="Health Leaderboard <leaderboard@yourdomain.com>"
```

Google Cloud blocks outbound port 25 but not 587, so Brevo works without any extra steps.

Finish section 4 by running `pnpm db:migrate` and `pnpm owner:bootstrap`.

### 7d. The systemd service and Caddy

Follow **section 5 of `docs/go-live-guide.md`**: create `/etc/systemd/system/health-app.service` and `/etc/caddy/Caddyfile` (with `sudo`), reload Caddy, then enable the service **without starting it**.

When Caddy reloads, it asks Let's Encrypt for a certificate. Check that it worked:

```bash
sudo journalctl -u caddy --since "5 min ago" | grep -i -E "certificate obtained|error"
```

If it failed, the usual cause is port 80 being blocked (the `web` tag missing from the VM in part 3e, or `ufw` in part 6b) or the DNS record not resolving yet (part 5).

The first start builds the app on the server. On an e2-medium this takes a few minutes, which fits within the service's 15-minute start timeout.

---

## 8. Sign off the launch gates, and do the restore drill

Follow **section 6 of `docs/go-live-guide.md`**. These Google-specific notes apply:

| Gate | On Google Cloud, true when |
|---|---|
| `TRUSTED_PROXY_CONFIGURED` | Caddy is set up as in part 7d. Ports 3001 and 5432 aren't open in the firewall rule or in `ufw`, so Caddy is the only way in. |
| `TRANSPORT_SECURITY_VERIFIED` | `https://<your domain>` loads with a valid certificate, and both database URLs use `sslmode=verify-full` |
| `STORAGE_ENCRYPTION_VERIFIED` | You've saved the disk evidence from part 4 (Encryption: Google-managed) |
| The rest | Exactly as in the go-live guide |

The `docker compose … exec` step in the restore drill runs as root, so use `sudo`.

**Getting the backup public key onto the server:** in the browser SSH window, click **Upload file** (the upload icon or ⚙ menu at the top) and pick `backup-public-key.asc`. It lands in your own home directory. Then:

```bash
sudo mv ~/backup-public-key.asc /opt/health-app/app/ && sudo chown healthapp:healthapp /opt/health-app/app/backup-public-key.asc
```

To check the backup, use **Download file** in the same window to copy `drill.tar.gpg` to your PC (where the private key lives) and run `pnpm backup:verify` there. Copy it to your home directory first so you can download it: `sudo cp /opt/health-app/backups/drill.tar.gpg ~/ && sudo chown $USER ~/drill.tar.gpg`.

Then run `pnpm launch:audit` and start the service, exactly as in "Check, then start" at the end of section 6.

**Test a reboot now, before friends rely on it.** This proves Docker, Postgres, the app and Caddy all come back by themselves after Google maintenance or an unexpected restart:

```bash
sudo reboot
# wait a minute, then from your PC:
curl -s https://<your domain>/api/health/ready   # {"status":"ready",...}
```

---

## 9. Smoke test and handover

These are the same as **sections 7, 8 and 9 of `docs/go-live-guide.md`**: the phone smoke test (check the invite email arrives, including in spam), the admin's guide, and the message for friends. Brevo's **Transactional → Logs** page shows whether each email was delivered.

---

## 10. Nightly backups, copied into Cloud Storage

A backup that only lives on the same machine is lost along with that machine. This sets up a nightly backup that is encrypted on the server and then uploaded to a bucket. The VM's service account can **create** files in the bucket, but can't read, list, overwrite or delete them.

### 10a. Create the bucket and give the VM write-only access

In **Cloud Shell**. Bucket names are global, so add something unique, e.g. your Project ID:

```bash
BUCKET=gs://<PROJECT_ID>-health-backups

gcloud storage buckets create $BUCKET \
  --location=europe-west2 --uniform-bucket-level-access --public-access-prevention

gcloud storage buckets add-iam-policy-binding $BUCKET \
  --member=serviceAccount:health-vm@<PROJECT_ID>.iam.gserviceaccount.com \
  --role=roles/storage.objectCreator
```

### 10b. Delete old backups automatically

Still in Cloud Shell:

```bash
cat > lifecycle.json <<'EOF'
{"rule": [{"action": {"type": "Delete"}, "condition": {"age": 60}}]}
EOF
gcloud storage buckets update $BUCKET --lifecycle-file=lifecycle.json
```

Backups older than 60 days are deleted. A month of nightly backups is small, so storage costs pennies.

### 10c. The backup script and its schedule

On the VM, as `healthapp` (`sudo -iu healthapp`), create `/opt/health-app/backup.sh`:

```bash
#!/bin/bash
# Nightly: encrypted backup, upload to Cloud Storage, keep 14 days on the server.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin:/snap/bin
cd /opt/health-app/app
set -a; . ./.env.local; set +a
export BACKUP_GPG_RECIPIENT='<key email>'
BUCKET='gs://<PROJECT_ID>-health-backups'
# The service account may only create files; composite uploads would need delete rights.
export CLOUDSDK_STORAGE_PARALLEL_COMPOSITE_UPLOAD_ENABLED=False

file="/opt/health-app/backups/$(date +%F).tar.gpg"
pnpm backup:create "$file"
gcloud storage cp "$file" "$BUCKET/"
find /opt/health-app/backups -name '*.tar.gpg' -mtime +14 -delete
echo "$(date -Is) backup uploaded: $(basename "$file")"
```

`gcloud` comes preinstalled on Google's Ubuntu images and signs in as the VM's service account by itself. Then:

```bash
chmod 700 /opt/health-app/backup.sh
mkdir -p /opt/health-app/backups
/opt/health-app/backup.sh   # run it once by hand; the file should appear in the bucket (Cloud Storage → Buckets)

crontab -e
# add this line: every night at 03:30 UTC
30 3 * * * /opt/health-app/backup.sh >> /opt/health-app/backups/backup.log 2>&1
```

To restore from a bucket copy, download it in the console (bucket → the file → **Download**), then follow the restore steps in `docs/deployment-runbook.md`.

Every now and then, download a recent backup and run `pnpm backup:verify` on it on your PC.

---

## 11. Keeping it running

**Uptime monitoring.** Point a free uptime monitor (e.g. UptimeRobot or Better Stack) at `https://<your domain>/api/health/ready`, so you hear about an outage before your friends do. (Google's own **Monitoring → Uptime checks** also works.)

**Day-to-day tasks** are the same as **section 10 of `docs/go-live-guide.md`** (deploying updates, logs, rotating secrets, incidents), apart from the nightly backup, which part 10 here replaces. Connect with the **SSH** button and use `sudo -iu healthapp` for anything inside `/opt/health-app`.

**Updating the server itself.** Security updates install automatically. About once a month, run `sudo apt update && sudo apt -y upgrade`. Reboot if `/var/run/reboot-required` exists, then check `/api/health/ready`.

**Google account hygiene**
- Turn on 2-step verification for the Google account that owns the project.
- Don't delete the VM, its disk or the reserved IP. Deleting the VM deletes the database and photos.
- Look at **Billing → Reports** now and then, and at the remaining trial credit on **Billing → Overview**.
- Optional: **Compute Engine → Snapshots → Create snapshot schedule** (daily, keep 7) and attach it to the `health-app` disk. It's a whole-machine backup on top of part 10, for a few dollars a month.

---

## 12. Before the trial ends: pick one

Do this **at least a week before** the trial end date on **Billing → Overview**.

| Option | What you do | Cost afterwards |
|---|---|---|
| **A. Stay on Google Cloud** | **Billing → Overview → Upgrade** (or "Activate full account"). Nothing else changes and the site keeps running. Any unused trial credit stays available until its expiry date. To halve the bill, stop the VM, change the machine type to `e2-small`, and start it again (keep the 2–4 GB swap file). | About $35–40/month on e2-medium, about $20 on e2-small |
| **B. Move to Oracle Cloud's free tier** | Set up the Oracle server with `docs/oracle-cloud-guide.md`, take a fresh backup here, restore it there (`docs/deployment-runbook.md`), copy the `.env.local` settings, then point the DNS record at the Oracle IP. Plan for an hour or two of downtime. | £0 |
| **C. Do nothing** | The site goes down when the trial ends, and the data is deleted some time after. **Don't let this happen by accident.** | — |

Upgrading only means Google may charge your card once the credit is used up. The budget alert from part 2 tells you when that starts.

---

## 13. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| "Zone does not have enough resources" when creating the VM | Use another zone in the same region: `europe-west2-b` or `-c` (part 3e). |
| The site times out in the browser | Port 443 is closed. Check the VM has the `web` network tag (**VM instances → health-app → Edit → Network tags**), the `allow-web` firewall rule exists, and `sudo ufw status` allows 443. |
| Caddy can't get a certificate | Port 80 is closed somewhere (same checks as above), or the A record doesn't point at the static IP yet. Check `sudo journalctl -u caddy`. |
| The SSH button stopped working | `ufw` is blocking port 22. Use **VM instances → health-app → Connect to serial console** (enable it under **Edit → Remote access** first), then `sudo ufw allow OpenSSH`. |
| `pg_dump: error: aborting because of server version mismatch` | The version 16 client is being used. Install `postgresql-client-18` (go-live guide section 2). |
| The build is killed or runs out of memory | Check the swap file is on (`free -h`, part 6a), or move to a bigger machine type (stop the VM → Edit → Machine type → start). |
| No emails arrive | Check Brevo's **Transactional → Logs**. If nothing shows there, check `journalctl -u health-app` for SMTP errors, and that `SMTP_USER` is the SMTP login (not your account email) and `SMTP_PASSWORD` is an SMTP key (not an API key). |
| The backup upload fails with `403` | The bucket permission from part 10a is missing, or the VM isn't running as `health-vm` (**VM instances → health-app → Details → Service account**). |
| The backup upload fails asking for `storage.objects.delete` | Parallel composite uploads are on. Check the `CLOUDSDK_STORAGE_PARALLEL_COMPOSITE_UPLOAD_ENABLED=False` line in the script. |
| `gcloud: command not found` in the backup log | Cron's PATH is missing `/snap/bin`. Check the `export PATH=…` line in the script, or use `/snap/bin/gcloud`. |
| Everything stopped and the VM shows as **Stopped** or **Suspended** | The trial ended or billing is off. Upgrade the billing account (part 12), then start the VM. |
