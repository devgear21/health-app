# Wearables: from here to friends syncing WHOOP (and later Apple), step by step

This walks you from today's state to friends' WHOOP data arriving in the live app, then Apple Watch after that. Do the steps in order. Each one says **what to do**, **how to check it worked**, and **what to do if it didn't**.

- Repository: **https://github.com/devgear21/health-app** (always this one).
- Live app: **https://healthapp-leadboard.duckdns.org**, on the Oracle VM, served by the `health-app` service from `/opt/health-app/app`, settings in `/opt/health-app/app/.env.local`.
- Background reading, if you want it: `docs/adr/0006-wearable-device-connections.md` (the decisions), `docs/wearable-integration-guide.md` (how WHOOP and Apple work).

---

## Where things stand (0%)

| Piece | State |
|---|---|
| Devices section in the "You" tab, Marker Source choice per marker | Built (ticket 01) |
| WHOOP connect, 6-hourly poll, 30-day pull on first connect | Built against WHOOP's published examples, **not yet tried on a real WHOOP account** (ticket 03) |
| Resting heart rate 30-day average | Built (ticket 04) |
| Consent pause/resume, disconnect, removal, erasure, export | Built (ticket 06) |
| WHOOP developer app setup wizard | Built, **not yet run by you** (ticket 08) |
| Sync health: "sync failed / reconnect" on the Devices card and in admin | **Not built** (ticket 05) |
| Apple Health (Health Auto Export) | **Not built**: waits for one real export file from you (ticket 02) |
| WHOOP webhooks | Later; polling every 6 hours is enough to start (ticket 07) |
| Production | Running the older code. WHOOP and Apple are switched **off** |

Nothing a friend sees changes until you switch WHOOP on in step 8.

---

## What you need before starting

- [ ] Your PC with **Git Bash**, this project folder, and the PostgreSQL/Mailpit containers running (`docker compose up -d` if they aren't).
- [ ] Your **SSH key** for the Oracle VM and its `ubuntu@<VM IP>` login (the same ones you used for go-live).
- [ ] Your **WHOOP** account (membership active) and the WHOOP app on your phone.
- [ ] About **2 hours** for steps 1 to 5. Steps 6 and 7 are Claude's work. Step 8 takes 30 minutes.
- [ ] For Apple later: an iPhone with an Apple Watch, and **Health Auto Export** with the **Premium** upgrade (App Store).

---

## Step 1 — Save the work that isn't committed yet (5 min)

Some documents from the wearables planning are still only on your PC: `GLOSSARY.md`, `docs/wearable-integration-guide.md`, `docs/adr/0006-wearable-device-connections.md`, the `.scratch/wearable-connections/` tickets and this guide.

1. Open the project in Git Bash.
2. Run:
   ```bash
   git status --short
   ```
   You should see those files and nothing unexpected.
3. Commit them:
   ```bash
   git add GLOSSARY.md docs/wearable-integration-guide.md docs/adr/0006-wearable-device-connections.md docs/wearables-step-by-step.md .scratch/wearable-connections
   git commit -m "Wearable connections spec, ADR, glossary and step-by-step guide"
   ```

**Check:** `git status --short` prints nothing.

---

## Step 2 — Put the code on GitHub (devgear21) (5 min)

The server pulls the branch **`live-standings`** from **devgear21/health-app**. Your new work is on your local branch `friends-rosters`, which already contains everything on devgear21's `live-standings`, so this is a clean fast-forward.

1. Make sure your PC pushes to devgear21:
   ```bash
   git remote -v
   ```
   - If `origin` shows `github.com/devgear21/health-app`, you're set.
   - If it shows anything else (for example `trickle-up/health-app`), point it at devgear21:
     ```bash
     git remote set-url origin https://github.com/devgear21/health-app
     ```
2. Push the branch itself, as a record:
   ```bash
   git push origin friends-rosters
   ```
3. Move `live-standings` on GitHub up to it (fast-forward only; it refuses if anything would be lost):
   ```bash
   git push origin friends-rosters:live-standings
   ```

**Check:** on https://github.com/devgear21/health-app/commits/live-standings the top commit is "Close wearable connections on member removal; remaining review fixes", or the guide commit from step 1.

**If the push says "rejected (non-fast-forward)":** someone (or the server) pushed to `live-standings` in the meantime. Stop and ask Claude to merge it; don't force-push.

---

## Step 3 — Deploy to the server, wearables still off (15 min)

This brings the friends and rosters work, plus the wearable groundwork, to production with no wearable card showing yet.

1. Back up first. In PowerShell:
   ```powershell
   ssh -i "<path to your key>" ubuntu@<VM IP>
   ```
   then on the VM:
   ```bash
   sudo -iu healthapp
   cd /opt/health-app/app
   set -a; . ./.env.local; set +a
   BACKUP_GPG_RECIPIENT=<your backup key fingerprint> DATABASE_URL=$MIGRATION_DATABASE_URL pnpm backup:create /opt/health-app/backups/$(date +%F)-before-wearables.tar.gpg
   ```
   `BACKUP_GPG_RECIPIENT` isn't in `.env.local`. Use the fingerprint of the backup key imported for `healthapp` (`gpg --list-keys` shows it).
2. Check the server is on the right branch and repo:
   ```bash
   git remote -v          # should show devgear21/health-app
   git branch --show-current   # should show live-standings
   git status --short     # see the note below if anything is listed
   ```
   **Note:** the server once had a hand-patched `scripts/backup-restore.ts`. That fix is in the new code, so if `git status` lists that file, run `git checkout scripts/backup-restore.ts` first.
3. Pull and restart:
   ```bash
   git pull --ff-only
   exit                     # back to the ubuntu user
   sudo systemctl restart health-app
   ```
   On start it runs the new database migrations (`device_connections`, `marker_sources`, `wearable_daily_values`) and rebuilds. Give it a couple of minutes.
4. Wait until it's ready:
   ```bash
   curl -s https://healthapp-leadboard.duckdns.org/api/health/ready
   ```

**Check:**
- `/api/health/ready` answers OK.
- Sign in on your phone. The "You" tab has **no Devices section** yet, which is correct while WHOOP is off.
- The leaderboard, friends page and rosters work as before.

**If it doesn't come up:** `sudo journalctl -u health-app -n 100`. Copy the error to Claude. The backup from step 3.1 is your safety net; never roll the database back by hand.

---

## Step 4 — Create the WHOOP developer app (30 min)

A small script, the wizard, walks you through it on your PC. It opens WHOOP's developer site with you, saves the app's keys, writes them to the server, and tests a connection with **your** WHOOP account.

1. In Git Bash, in the project folder:
   ```bash
   bash scripts/setup-whoop.sh
   ```
2. It has six stages. What to answer:

   | Stage | What you do |
   |---|---|
   | 1. Where the app runs | Domain: `healthapp-leadboard.duckdns.org`. SSH login: `ubuntu@<VM IP>`. Key path with forward slashes, e.g. `C:/Users/<you>/Documents/.ssh/<key file>` |
   | 2. Create the app | On developer.whoop.com, create an app. Add **both** redirect URLs it prints (the production one and `http://localhost:3000/...`). Tick the five scopes it lists |
   | 3. Webhook URL | Paste the webhook URL it prints. The route isn't built yet (ticket 07); that's fine |
   | 4. Client ID and secret | Copy both from WHOOP's app page. It saves them to your local `.env.local` |
   | 5. Production settings | Say **yes** to writing the settings to the VM. When asked about `WHOOP_ENABLED`, answer **no / false for now**. Restarting is fine |
   | 6. Connect test | Your browser opens WHOOP. Sign in and approve. The page then fails to load on `localhost:3000`, which is expected; the wizard picks up the code itself and reports OK |

**Check:** the wizard ends with a summary and no red ✗. Anything it skipped is listed at the end; do those by hand.

**Good to know:** new WHOOP apps are on the **Sandbox** tier, which allows **at most 10 people** to connect. Fine for friends; WHOOP reviews the app if you ever need more.

---

## Step 5 — Try WHOOP on your PC with your own account (30 min)

The local WHOOP redirect is `localhost:3000`, so this uses the development server (`pnpm dev`), **not** `pnpm local`, which runs on 3001.

1. In `.env.local` on your PC, set:
   ```
   WHOOP_ENABLED=true
   ```
   (The wizard already filled `WHOOP_CLIENT_ID`, `WHOOP_CLIENT_SECRET`, `WHOOP_REDIRECT_URI` and `WEARABLE_TOKEN_KEY`.)
2. Terminal 1 (the website):
   ```bash
   pnpm dev
   ```
3. Terminal 2 (the background worker, which does the WHOOP polling):
   ```bash
   pnpm worker
   ```
4. In a browser on the PC, open http://localhost:3000, sign in, go to **You → Devices → WHOOP → Connect**, then approve on WHOOP.
5. You land back on the Devices section with "WHOOP connected". Within a minute or two the worker pulls your last 30 days.

**Check:**
- Devices shows WHOOP **connected**, "Supplies Resting heart rate, Sleep", and a **Last synced** time.
- Your recent **sleep** nights appear as readings.
- After a few minutes, a **resting heart rate** "Wearable 30-day average" appears, if WHOOP has 20 or more of the last 30 nights.
- **Pause test:** in **You → Consent choices**, withdraw health-data consent. Devices shows "Syncing is paused…". Grant it again: the message says WHOOP will re-send 30 days.
- **Disconnect test:** press **Disconnect**. Your readings stay. If the WHOOP app lists connected apps, this one should be gone. (The revoke call follows WHOOP's documentation but hasn't been tried on a real account yet; tell Claude if it's still listed.)

**If the numbers look wrong** (sleep hours or heart rate different from the WHOOP app): this is exactly what step 6 is for. Note two or three examples (date, what WHOOP shows, what the app shows) and give them to Claude.

---

## Step 6 — Check the mapping against your real WHOOP data (Claude, ~1 hour)

So far WHOOP data is read using the examples in WHOOP's documentation. This step replaces them with recordings from your own account and makes the equivalence tests (INT-09) pass on them: a synced night must score the same as the same night typed in by hand.

Ask Claude:

> Finish ticket 03 in .scratch/wearable-connections: record one page of my WHOOP sleep and recovery data into tests/fixtures/whoop (names and emails stripped), and make the INT-09 parity tests pass on it. Here are any mismatches I saw in step 5: …

Claude may need you to connect once more on `pnpm dev` while it records.

**Check:** the reply says ticket 03 is resolved and `tests/parity/whoop-manual.test.ts` passes on the recordings.

---

## Step 7 — Build "sync health" (Claude, ~1 hour)

Without this, if a friend's WHOOP link breaks (password change, app removed, WHOOP outage), nothing tells them, and their data quietly stops. Ticket 05 adds a status line and a **Reconnect** button on the Devices card, plus a list in the admin operations view. There are no emails.

Ask Claude:

> /mattpocock-skills:implement 05

**Check:** the reply ends with the ticket resolved, the tests passing, and the work committed.

Then repeat **steps 2 and 3** to put steps 6 and 7 on the server. WHOOP is still off.

---

## Step 8 — Switch WHOOP on in production (30 min)

1. Re-run the wizard and, at stage 5, answer **yes** to `WHOOP_ENABLED`:
   ```bash
   bash scripts/setup-whoop.sh
   ```
   (Or, on the VM, edit `/opt/health-app/app/.env.local` to `WHOOP_ENABLED=true` and `sudo systemctl restart health-app`.)
2. Wait for `/api/health/ready`.
3. On **your phone**, open the live app → **You → Devices → WHOOP → Connect** and approve.
4. Repeat the checks from step 5 on the live app (connected, Last synced, sleep readings, then the 30-day average later).
5. Watch the worker for an hour:
   ```bash
   sudo journalctl -u health-app -f
   ```
   Look for `whoop_poll` lines without "crashed".

**Check:** your own WHOOP data shows on the live app, the same as on your PC in step 5.

**If WHOOP says "redirect_uri mismatch":** the production redirect URL on developer.whoop.com must be exactly `https://healthapp-leadboard.duckdns.org/api/integrations/whoop/callback`.

---

## Step 9 — Tell friends (5 min)

Up to **10** friends (WHOOP Sandbox limit). Message you can send:

> If you wear a WHOOP: in the app, go to **You → Devices → WHOOP → Connect** and approve. Your last 30 days of sleep and resting heart rate come in within a few minutes, then update every 6 hours. You can still type readings by hand. If you ever withdraw health-data consent, syncing pauses; grant it again and the missed days come back. **Disconnect** stops new readings and keeps the ones already saved.

**Check:** in a day or two, each WHOOP friend's Devices card shows a recent **Last synced** time. If one doesn't, ask them to press **Connect** again; once step 7 is done, their card shows the reason too.

---

## Step 10 — Apple Watch (later, when you're ready)

Apple has no server API. Each friend's iPhone sends the data with the **Health Auto Export** app (Premium). Before it can be built, Claude needs one real export from you.

1. On your iPhone, install **Health Auto Export** and buy **Premium**.
2. Create an export: format **JSON**, last **30 days**, metrics **VO₂ max, Resting heart rate, Sleep analysis (not summarised), Body fat percentage, Body mass**.
3. Export it to Files and copy the file to your PC.
4. Ask Claude:
   > Ticket 02 in .scratch/wearable-connections: here's my Health Auto Export file at `<path>`. Keep my values / replace them with made-up ones (pick one). Then /mattpocock-skills:implement 02.
5. Deploy it (steps 2 and 3).
6. Switch it on: on the VM, set `APPLE_INGEST_ENABLED=true` in `.env.local`, then `sudo systemctl restart health-app`.
7. On your phone: **You → Devices → Apple Health → Connect**. Copy the URL and token it shows **once** into a Health Auto Export **REST API automation**, then run **Export now** for the last 30 days.

**Check:** VO₂ max, sleep and (if you have a smart scale) body fat and weight appear, marked as from Apple Watch or your scale.

---

## Step 11 — Living with it (ongoing)

| What | How often | How |
|---|---|---|
| Is syncing working? | Weekly | Admin operations view (after step 7), or `sudo journalctl -u health-app --since "1 day ago" \| grep whoop` |
| Backups | Nightly (cron) | As in the go-live guide. Backups hold WHOOP tokens only in encrypted form; the key (`WEARABLE_TOKEN_KEY`) is not in the backup, so **keep a copy of `.env.local` somewhere safe and separate** |
| After restoring a backup | Only then | Re-run any erasures done since that backup **before** starting the worker (see `docs/retention-erasure-runbook.md`) |
| A friend leaves | When it happens | Removing them closes their WHOOP link and revokes it at WHOOP automatically |
| A friend asks for their data or for erasure | When it happens | Their export includes their devices and nightly values; erasure removes them and revokes WHOOP |
| More than 10 WHOOP users | If ever | Ask WHOOP to review the app from developer.whoop.com |

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| No Devices section in "You" | `WHOOP_ENABLED` is false, or the app wasn't restarted | Set it, then `sudo systemctl restart health-app` |
| WHOOP page says redirect mismatch | Redirect URL on developer.whoop.com differs | Must be exactly `https://healthapp-leadboard.duckdns.org/api/integrations/whoop/callback` (and `http://localhost:3000/api/integrations/whoop/callback` for your PC) |
| "That WHOOP account is already connected to another member" | The same WHOOP account is linked to a different person in the app | That person disconnects first |
| Connected but "Not synced yet" after 15 min | The worker isn't running, or the WHOOP keys are wrong | `journalctl -u health-app` and look for `whoop_poll`. On your PC, make sure `pnpm worker` is running |
| Sleep shows, resting heart rate average doesn't | Fewer than 20 nights in the last 30 days | Normal; it appears once there are 20 |
| A friend's data stopped | Their WHOOP link was revoked or expired | They press **Connect** again (Reconnect after step 7) |
| Syncing paused message | Health-data consent is withdrawn | Grant it again in **You → Consent choices** |

---

## Checklist (100%)

- [ ] 1. Docs committed
- [ ] 2. Pushed to devgear21: `friends-rosters` and `live-standings`
- [ ] 3. Deployed with WHOOP off; app healthy
- [ ] 4. WHOOP developer app created; wizard green
- [ ] 5. WHOOP works on your PC with your account (connect, sync, pause, disconnect)
- [ ] 6. Ticket 03 finished with your real WHOOP data (Claude)
- [ ] 7. Ticket 05 sync health built (Claude), deployed
- [ ] 8. WHOOP switched on in production; your own data syncing
- [ ] 9. Friends told (10 or fewer)
- [ ] 10. Apple: export captured, ticket 02 built, switched on
- [ ] 11. Weekly sync check and nightly backups in place
