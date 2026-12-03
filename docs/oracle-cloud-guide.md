# Go-live on Oracle Cloud's Always Free tier

The complete path from an empty Oracle account to friends using the live site, at no hosting cost. It uses the same setup as `docs/go-live-guide.md` (one Linux server running PostgreSQL in Docker, the app and its worker under systemd, and Caddy for HTTPS), on an Oracle **Ampere A1** instance. Oracle-specific steps are written out in full here. Steps that are exactly the same as the VPS guide point to the relevant section of that guide.

**What you end up with**
- One **Ampere A1** virtual machine (ARM, 2 cores, 12 GB RAM, 100 GB disk) running Ubuntu 24.04.
- PostgreSQL 18 in Docker, reachable only from the machine itself, over TLS.
- The web app and the background worker under systemd. The worker sends every email, runs calculations and publishes the daily standings.
- Caddy serving HTTPS on your domain, with a certificate it renews itself.
- Nightly encrypted backups, copied off the machine into Oracle Object Storage.
- Email sent through **Brevo**.

**Cost:** £0 for hosting if you stay within the Always Free limits. You pay only for the domain. Brevo's free plan (300 emails/day) is enough.

**Why Oracle and not Render's free tier:** Render's free tier blocks SMTP, sleeps (which stops the worker) and has no disk (see `docs/render-brevo-guide.md`). Oracle's Always Free machine has none of those limits: it runs all the time, can send email on port 587 and has a real disk.

**What's different from the VPS guide**

| Topic | VPS guide | Oracle |
|---|---|---|
| Firewall | `ufw` | Oracle **Security List** plus the image's own **iptables** rules. Don't install `ufw` (part 6). |
| CPU architecture | Usually x86 | ARM (aarch64). Everything this app uses runs on ARM. |
| Login user | `root` | `ubuntu` with `sudo` |
| Disk encryption evidence | Ask the host | Oracle encrypts block and boot volumes at rest by default (part 4) |
| Off-server backups | Copy them somewhere yourself | Object Storage bucket with a write-only upload link (part 10) |
| Extra risks | None | Idle reclamation and "out of capacity" (parts 2 and 4) |

> Always Free limits at the time of writing: Ampere A1 up to 4 cores and 24 GB RAM in total, 200 GB of block storage in total (boot volumes included), 20 GB of Object Storage, 10 TB of outbound traffic per month. Check Oracle's "Always Free Resources" page before you start, because Oracle changes these from time to time.

---

## 1. Before you start

- [ ] **A payment card.** Oracle requires one to verify your identity, even for the free tier. It places a small temporary hold, which is then released.
- [ ] **A domain you own**, e.g. `leaderboard.yourdomain.com`. Brevo needs it to send from, and Caddy needs it for the HTTPS certificate.
- [ ] **A Brevo account with an authenticated domain and an SMTP key.** Follow part 2 of `docs/render-brevo-guide.md`. That part isn't specific to Render. Start it first, because DNS changes can take a while to spread.
- [ ] **A GPG key pair for backups.** Keep the private key **off** the server, for example on your PC. You'll upload only the public key.
- [ ] **The owner's decisions** from `docs/go-live-guide.md` section 1: the scoring weights, the VO₂ target, the privacy note and its version label, and willingness to sign off the launch gates.
- [ ] **The code pushed.** Commit everything on the branch you'll deploy and push it. GitHub Actions doesn't run on this repo, so run the checks locally first: `pnpm typecheck && pnpm lint && pnpm test`, plus the integration suite from section 0 of the go-live guide.
- [ ] **An SSH key on your PC.** In PowerShell or Git Bash:

  ```bash
  ssh-keygen -t ed25519 -f ~/.ssh/oracle_health -C "oracle-health"
  ```

  This creates `oracle_health` (private, never share it) and `oracle_health.pub` (public, you'll paste it into Oracle) in `C:\Users\<you>\.ssh\`.

---

## 2. Create the Oracle account

1. Go to **oracle.com/cloud/free** and choose **Start for free**.
2. Fill in your details and verify the email address.
3. **Choose your home region carefully. You can't change it later**, and Always Free compute only runs in your home region. Pick one close to your users, e.g. **UK South (London)** or **Germany Central (Frankfurt)**. Popular regions sometimes run out of free A1 capacity (part 4). Upgrading the account (step 5) usually avoids this.
4. Add the card and finish signing up. Setting up the account can take a few minutes, up to an hour. Wait for the "Your account is ready" email before going further.
5. **Upgrade to Pay As You Go (recommended).** In the console, open the menu (☰) and go to **Billing & Cost Management → Upgrade and Manage Payment → Upgrade your account**. Approval takes from a few minutes to a day.
   - **You still pay nothing** as long as you use only Always Free resources.
   - Oracle **reclaims idle Always Free instances** on free accounts. If, over 7 days, the machine's CPU (95th percentile), network and memory use all stay below 20%, Oracle may stop it. A friends-only app is idle most of the time, so this is a real risk. Pay As You Go accounts are exempt.
   - Pay As You Go accounts also get A1 capacity much more easily.
6. **Set a budget alert**, so a resource that isn't free never goes unnoticed: **Billing & Cost Management → Budgets → Create Budget**. Set the scope to your tenancy (the root compartment), the amount to `1` (in your currency) and an alert rule at **100% of actual spend** that emails you.

**Rule for the rest of this guide:** only create resources labelled **"Always Free-eligible"**. If a form doesn't show that label next to the shape or size you picked, stop and check.

---

## 3. Network: VCN and firewall rules

The instance needs a virtual cloud network (VCN) with internet access, plus rules that let web traffic in.

1. Menu → **Networking → Virtual cloud networks**. Check that the region in the top bar is your home region.
2. **Actions → Start VCN Wizard → Create VCN with Internet Connectivity → Start VCN Wizard.**
3. Name it `health-vcn`, keep the default address ranges, then **Next → Create**. The wizard creates a public subnet, a private subnet, an internet gateway and route tables. All of it is free.
4. Open `health-vcn` → **Subnets** → the **public** subnet → its **Default Security List**, then **Security rules → Add Ingress Rules**. Add these:

   | Source CIDR | IP protocol | Destination port | Why |
   |---|---|---|---|
   | `0.0.0.0/0` | TCP | `80` | Caddy's certificate check and the HTTP → HTTPS redirect |
   | `0.0.0.0/0` | TCP | `443` | HTTPS |
   | `0.0.0.0/0` | UDP | `443` | HTTP/3 (optional; Caddy uses it when it can) |

   The list already allows SSH (TCP 22) from anywhere. For extra safety, edit that rule so its source is only your home IP followed by `/32`. Remember to update it if your home IP changes.
5. Leave the egress rule ("all traffic to `0.0.0.0/0`") as it is. The server needs it to reach Brevo (port 587), GitHub, npm and Let's Encrypt.

Do **not** open 3001 (the app) or 5432 (Postgres). Only Caddy should be reachable from outside.

---

## 4. Create the instance

1. Menu → **Compute → Instances → Create instance**.
2. **Name:** `health-app`.
3. **Placement:** keep the first availability domain for now. If you get "Out of capacity" (below), come back and try the others.
4. **Image and shape → Edit:**
   - **Image:** **Change image → Canonical Ubuntu → 24.04**. Pick the normal image, not "Minimal". Its build should say **aarch64**. If you see only x86 builds, choose the shape first and the matching ARM image will appear.
   - **Shape:** **Change shape → Ampere → VM.Standard.A1.Flex**, with **2 OCPUs and 12 GB memory**. That's half the free allowance and plenty for this app, including building it on the server. You can go up to 4 OCPUs / 24 GB, but then you have nothing left for a second machine.
5. **Networking:** select `health-vcn` and its **public** subnet, and choose **Assign a public IPv4 address**.
6. **Add SSH keys:** **Upload public key files** → choose `C:\Users\<you>\.ssh\oracle_health.pub`. (Or **Paste public keys** with the file's contents.)
7. **Boot volume:** tick **Specify a custom boot volume size** and enter **100 GB**. The default is about 47 GB; 100 GB leaves room for photos and backups while staying well inside the 200 GB free total. Keep **Use in-transit encryption** ticked.
8. **Create.** After a minute or two the state turns **Running**. Copy the **Public IP address** from the instance page.

**"Out of capacity for shape VM.Standard.A1.Flex"?** This is common in busy regions.
- Try each availability domain in the Placement section.
- Try a smaller shape (1 OCPU / 6 GB) for now. You can resize later with **Edit → Shape** while the instance is stopped.
- Try again at a different time of day.
- The most reliable fix is the Pay As You Go upgrade (part 2, step 5).

**Evidence for `STORAGE_ENCRYPTION_VERIFIED`:** open the instance → **Boot volume** → the volume's details. It shows the encryption key as **Oracle-managed key**, which means the volume is encrypted at rest with AES-256. Take a screenshot, and save a link to the Oracle Block Volume documentation that says all volumes are encrypted at rest. Keep both with your launch evidence (part 8).

**The public IP** stays the same for as long as the instance exists, including across reboots and stops. You only lose it if you terminate the instance, so never terminate it.

---

## 5. Connect, and point your domain at the server

From your PC:

```bash
ssh -i ~/.ssh/oracle_health ubuntu@<public IP>
```

Answer `yes` to the fingerprint question the first time. You're now `ubuntu`, which can use `sudo`. To work as root for part 6, run `sudo -i`.

**DNS:** at your registrar, create an **A record** for your chosen name (e.g. `leaderboard`) pointing at the public IP. Do it now, because Caddy can only get its certificate once the name resolves. Check from your PC with `nslookup leaderboard.yourdomain.com`.

**Optional, recommended:** make connecting easier by adding this to `C:\Users\<you>\.ssh\config`:

```
Host health
  HostName <public IP>
  User ubuntu
  IdentityFile ~/.ssh/oracle_health
```

From then on, `ssh health` is enough.

---

## 6. Prepare the server

This replaces section 2 of the go-live guide. Run everything as root (`sudo -i`), **in this order**.

### 6a. Firewall: open 80 and 443 in iptables (before Docker)

Oracle's Ubuntu images come with their own iptables rules, saved in `/etc/iptables/rules.v4`. They accept SSH and reject everything else. Opening the ports in the Security List (part 3) isn't enough: the machine itself rejects the traffic too.

**Don't install or enable `ufw`.** It conflicts with these rules, and Oracle advises against it on its images. Instead, add rules just above the image's `REJECT` rule:

```bash
apt update && apt -y install iptables-persistent   # usually already installed; keep the current rules if asked

REJECT_LINE=$(iptables -L INPUT --line-numbers | awk '/REJECT/ {print $1; exit}')
iptables -I INPUT "$REJECT_LINE" -m state --state NEW -p udp --dport 443 -j ACCEPT
iptables -I INPUT "$REJECT_LINE" -m state --state NEW -p tcp --dport 443 -j ACCEPT
iptables -I INPUT "$REJECT_LINE" -m state --state NEW -p tcp --dport 80  -j ACCEPT
netfilter-persistent save

iptables -L INPUT --line-numbers   # 80 and 443 should now appear above the REJECT line
```

**Run `netfilter-persistent save` now, before installing Docker, and never again while Docker is running.** Docker adds its own rules, and saving them into `rules.v4` causes duplicated, broken rules after the next reboot. If you need to change the firewall later, edit `/etc/iptables/rules.v4` by hand and reboot.

### 6b. Packages, Docker, Node, Caddy, the app user

```bash
apt -y upgrade
apt -y install git curl gnupg debian-keyring debian-archive-keyring apt-transport-https

# PostgreSQL 18 client tools from the PostgreSQL apt repo.
# Ubuntu 24.04's own postgresql-client is version 16, and its pg_dump refuses to back up a version 18 server.
apt -y install postgresql-common
/usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
apt -y install postgresql-client-18
pg_dump --version   # should print 18.x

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

All of these packages publish ARM (arm64) builds, so nothing special is needed for the Ampere CPU.

### 6c. Quick checks

```bash
df -h /            # the root filesystem should be close to 100 GB; Oracle's image grows it on first boot
free -h            # about 12 GB of memory
uname -m           # aarch64
timedatectl        # the server clock is in UTC; that's fine, the app uses OWNER_TIME_ZONE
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

Follow **section 3 of `docs/go-live-guide.md`** exactly, as `healthapp`. It clones the repo into `/opt/health-app/app`, creates the self-signed certificate, writes `compose.prod.yml` and starts PostgreSQL. The `postgres:18-alpine` image has an ARM build, and Docker picks it automatically.

The one step there that says "as root" (`chown 70:70 …`): exit back to `ubuntu` and run it with `sudo`.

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

Oracle blocks outbound port 25 but not 587, so Brevo works without any extra steps.

Finish section 4 by running `pnpm db:migrate` and `pnpm owner:bootstrap`.

### 7d. The systemd service and Caddy

Follow **section 5 of `docs/go-live-guide.md`**: create `/etc/systemd/system/health-app.service` and `/etc/caddy/Caddyfile` (with `sudo`), reload Caddy, then enable the service **without starting it**.

When Caddy reloads, it asks Let's Encrypt for a certificate. Check that it worked:

```bash
sudo journalctl -u caddy --since "5 min ago" | grep -i -E "certificate obtained|error"
```

If it failed, the usual cause is port 80 being blocked (part 3 or 6a) or the DNS record not resolving yet (part 5).

The first start builds the app on the server. On 2 Ampere cores this takes a few minutes, which fits within the service's 15-minute start timeout.

---

## 8. Sign off the launch gates, and do the restore drill

Follow **section 6 of `docs/go-live-guide.md`**. These Oracle-specific notes apply:

| Gate | On Oracle, true when |
|---|---|
| `TRUSTED_PROXY_CONFIGURED` | Caddy is set up as in part 7d. Ports 3001 and 5432 aren't open in the Security List, so Caddy is the only way in. |
| `TRANSPORT_SECURITY_VERIFIED` | `https://<your domain>` loads with a valid certificate, and both database URLs use `sslmode=verify-full` |
| `STORAGE_ENCRYPTION_VERIFIED` | You've saved the boot-volume evidence from part 4 (encryption key: Oracle-managed) |
| The rest | Exactly as in the go-live guide |

The `docker compose … exec` step in the restore drill runs as root, so use `sudo`. Copy the backup public key to the server first, from your PC:

```bash
scp -i ~/.ssh/oracle_health backup-public-key.asc ubuntu@<public IP>:/tmp/
# then on the server:
sudo mv /tmp/backup-public-key.asc /opt/health-app/app/ && sudo chown healthapp:healthapp /opt/health-app/app/backup-public-key.asc
```

To check the backup, copy `drill.tar.gpg` back to your PC (where the private key lives) with `scp` and run `pnpm backup:verify` there.

Then run `pnpm launch:audit` and start the service, exactly as in "Check, then start" at the end of section 6.

**Test a reboot now, before friends rely on it.** This proves the firewall rules, Docker, Postgres, the app and Caddy all come back by themselves after Oracle maintenance or an unexpected restart:

```bash
sudo reboot
# wait a minute, then from your PC:
curl -s https://<your domain>/api/health/ready   # {"status":"ready",...}
```

---

## 9. Smoke test and handover

These are the same as **sections 7, 8 and 9 of `docs/go-live-guide.md`**: the phone smoke test (check the invite email arrives, including in spam), the admin's guide, and the message for friends. Brevo's **Transactional → Logs** page shows whether each email was delivered.

---

## 10. Nightly backups, copied into Object Storage

A backup that only lives on the same machine is lost along with that machine. This sets up a nightly backup that is encrypted on the server and then uploaded to an Object Storage bucket, using a link that can write files but can't read or list them.

### 10a. Create the bucket

1. Menu → **Storage → Object Storage & Archive Storage → Buckets → Create Bucket**.
2. Name: `health-backups`. Storage tier: **Standard**. Leave **Visibility: Private** (the default). Create.

### 10b. A write-only upload link

1. Open the bucket → **Pre-Authenticated Requests → Create Pre-Authenticated Request**.
2. Target: **Bucket**. Access type: **Permit object writes**. Leave object listing off.
3. **Expiration:** set it a year ahead, and put a reminder in your calendar a week before. When the link expires, the uploads start failing.
4. **Create**, then **copy the URL immediately**, because Oracle shows it only once. It ends in `/o/`.

Anyone with this URL can add files to the bucket, but can't read, list or delete them. The backups are GPG-encrypted, so even the uploaded files are unreadable without your private key.

### 10c. Delete old backups automatically (stay under 20 GB)

1. Lifecycle rules need permission first. Menu → **Identity & Security → Policies** → choose the root compartment → **Create Policy**. Name it `objectstorage-lifecycle`, choose **Show manual editor**, and enter (with your region's identifier, e.g. `uk-london-1`):

   ```
   Allow service objectstorage-<region identifier> to manage object-family in tenancy
   ```

2. Open the bucket → **Lifecycle Policy Rules → Create Rule**. Name it `delete-after-60-days`, Lifecycle action **Delete**, number of days **60**. Create.

### 10d. The backup script and its schedule

As `healthapp` (`sudo -iu healthapp`), create `/opt/health-app/backup.sh`:

```bash
#!/bin/bash
# Nightly: encrypted backup, upload to Object Storage, keep 14 days on the server.
set -euo pipefail
cd /opt/health-app/app
set -a; . ./.env.local; set +a
export BACKUP_GPG_RECIPIENT='<key email>'
UPLOAD_URL='<the pre-authenticated request URL, ending in /o/>'

file="/opt/health-app/backups/$(date +%F).tar.gpg"
pnpm backup:create "$file"
curl --fail --silent --show-error --upload-file "$file" "${UPLOAD_URL}$(basename "$file")"
find /opt/health-app/backups -name '*.tar.gpg' -mtime +14 -delete
echo "$(date -Is) backup uploaded: $(basename "$file")"
```

Then:

```bash
chmod 700 /opt/health-app/backup.sh
mkdir -p /opt/health-app/backups
/opt/health-app/backup.sh   # run it once by hand; the file should appear in the bucket in the console

crontab -e
# add this line: every night at 03:30 UTC
30 3 * * * /opt/health-app/backup.sh >> /opt/health-app/backups/backup.log 2>&1
```

To restore from a bucket copy, download it in the console (bucket → the file → **⋮ → Download**), then follow the restore steps in `docs/deployment-runbook.md`.

Every now and then, download a recent backup and run `pnpm backup:verify` on it on your PC.

---

## 11. Keeping it running

**Uptime monitoring.** Point a free uptime monitor (e.g. UptimeRobot or Better Stack) at `https://<your domain>/api/health/ready`, so you hear about an outage before your friends do.

**If you stayed on the free account (not Pay As You Go):** Oracle may stop the instance when it's idle (part 2). You'll get an email, and the instance shows as **Stopped**. Start it again from **Compute → Instances → health-app → Start**. Nothing is lost, and everything comes back by itself (you tested this with the reboot in part 8). If this keeps happening, upgrade to Pay As You Go. It's still free within the limits.

**Day-to-day tasks** are the same as **section 10 of `docs/go-live-guide.md`** (deploying updates, logs, rotating secrets, incidents), apart from the nightly backup, which part 10 here replaces. Connect with `ssh health` (or `ssh -i ~/.ssh/oracle_health ubuntu@<IP>`) and use `sudo -iu healthapp` for anything inside `/opt/health-app`.

**Updating the server itself.** Security updates install automatically. About once a month, run `sudo apt update && sudo apt -y upgrade`. Reboot if `/var/run/reboot-required` exists, then check `/api/health/ready`.

**Oracle account hygiene**
- Keep your Oracle sign-in protected with multi-factor authentication (Oracle asks you to set it up on first sign-in).
- Don't terminate the instance or its boot volume. That deletes the database and photos, and releases the IP address.
- Look at **Billing & Cost Management → Cost Analysis** now and then. It should say £0.

---

## 12. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| "Out of capacity" when creating the instance | Try other availability domains, a smaller shape, or later. Upgrading to Pay As You Go usually fixes it (part 4). |
| The site times out in the browser | Port 443 is closed in the Security List (part 3) or in iptables (part 6a). Check both: `sudo iptables -L INPUT --line-numbers` must show 443 above the REJECT line. |
| Caddy can't get a certificate | Port 80 is closed somewhere, or the A record doesn't point at the instance's public IP yet. Check `sudo journalctl -u caddy`. |
| SSH stopped working | Your home IP changed and the Security List only allows the old one. Use **Cloud Shell** in the console, or edit the rule's source. As a last resort, use the instance's **Console connection**. |
| After a reboot, containers have no network or Postgres won't start | Docker's rules were saved into `rules.v4`. Remove the lines mentioning `DOCKER` from `/etc/iptables/rules.v4` and reboot (part 6a). |
| `pg_dump: error: aborting because of server version mismatch` | The version 16 client is being used. Install `postgresql-client-18` (part 6b). |
| The build runs out of memory | The instance is smaller than 2 OCPU / 12 GB. Resize it, or add swap: `fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile`, then add `/swapfile none swap sw 0 0` to `/etc/fstab`. |
| No emails arrive | Check Brevo's **Transactional → Logs**. If nothing shows there, check `journalctl -u health-app` for SMTP errors, and that `SMTP_USER` is the SMTP login (not your account email) and `SMTP_PASSWORD` is an SMTP key (not an API key). |
| The backup upload fails with HTTP 404 | The pre-authenticated request has expired or was deleted. Create a new one (part 10b) and update `UPLOAD_URL`. |
| The instance shows as Stopped and you didn't stop it | Idle reclamation on a free account. Start it again, and consider Pay As You Go (part 11). |
