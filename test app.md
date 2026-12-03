# Testing the app end to end

A hands-on checklist for trying every part of Health Leaderboard yourself. Commands are for **Windows PowerShell** (no `&&`; use `;` or run them one at a time).

There are two ways to run the app. You'll probably use both:

| | **A. Your real local app** (`pnpm local`) | **B. Synthetic demo** (`pnpm dev:synthetic`) |
|---|---|---|
| Purpose | Real use on this PC, and the **only way to test the PWA install** | A board already full of 30 made-up people, so you can see the leaderboard, graphs and awards straight away |
| Database | `health_app_local` | `health_app` (separate, so nothing leaks between them) |
| Address | `http://localhost:3001`, or your ngrok https address | `http://localhost:3000` |
| Build | Production build. The offline service worker runs, so the app is installable | Dev mode. No service worker, so it **can't be installed** |
| Emails | Mailpit at http://localhost:8025 | Mailpit at http://localhost:8025 |

---

## 0. One-time setup

1. Start **Docker Desktop**.
2. In the project folder:
   ```powershell
   docker compose up -d     # Postgres + Mailpit
   pnpm install
   ```
3. Check Mailpit opens at http://localhost:8025. Every email the app sends (invites, verification, password resets, notices) lands there. Nothing reaches real inboxes.

---

## 1. Credentials

### A. Real local app (`pnpm local`)

| Who | Email | Password |
|---|---|---|
| **Owner** (all roles: participant, reviewer, competition admin, product owner) | The email you used with `pnpm owner:bootstrap` | The password you chose then. It's stored hashed, so it can't be read back |
| Friends | Whatever you invited | Each one sets their own when they accept the invite |

To see which accounts exist in the "Friends" group:

```powershell
'select u.email, u.name from groups g join memberships m on m.group_id=g.id join "user" u on u.id=m.user_id where g.name=''Friends'';' | docker exec -i health-app-main-postgres-1 psql -U health_migrator -d health_app_local
```

**Forgot the owner password?** Open `/forgot-password`, enter the owner email, open the reset email in Mailpit (http://localhost:8025), follow the link and set a new password (at least 12 characters).

### B. Synthetic demo (`pnpm dev:synthetic`)

| Who | Email | Password |
|---|---|---|
| Synthetic Tester (all roles) | `tester@example.invalid` | `SyntheticTest123!` |
| 29 synthetic peers | `synthetic-02@example.invalid` … `synthetic-30@example.invalid` | No password set. They're there to fill the board |

The demo data is built once. To rebuild it with today's dates: `$env:SYNTHETIC_RESEED=1; pnpm dev:synthetic`.

---

## 2. Starting the app

### A. Real local app

`.env.local` sets `APP_BASE_URL` and `BETTER_AUTH_URL`, and **sign-in only works at that address**. Right now both point at your ngrok https address. Choose one:

- **PC only:** set both to `http://localhost:3001`, then run `pnpm local`.
- **PC and phone (needed for the phone PWA test):** leave them on the ngrok address. In a second terminal, run `ngrok http 3001 --url <your-ngrok-domain>`, then run `pnpm local`. Use the ngrok address on **every** device, including the PC.

`pnpm local` runs the migrations, rebuilds if the code changed (`pnpm local --rebuild` forces a rebuild), then starts the web app and the background worker. Leave it running. Stop it with Ctrl+C.

### B. Synthetic demo

```powershell
pnpm dev:synthetic
```

Then open http://localhost:3000. Run A and B one at a time: both use Mailpit, and the worker log is easier to read with one running.

---

## 3. Test checklist

Tick each box as you go. **Expect** is what should happen. If something different happens, note the page, what you did and what you saw.

Tip: open a **second browser profile or a private window** for the "friend" account, so you can stay signed in as the owner in the first one.

### 3.1 Sign-in and account basics
- [ ] Open `/` while signed out. **Expect:** you're sent to sign-in.
- [ ] Sign in with a wrong password. **Expect:** a clear error and no sign-in.
- [ ] Sign in with the right password. **Expect:** first time, you land on `/welcome`; after that, `/dashboard`.
- [ ] Forgot password: request a reset, use the Mailpit link, set a new password, sign in with it. **Expect:** the old password no longer works.
- [ ] Open a made-up address such as `/nope`. **Expect:** the styled not-found page.
- [ ] Profile → **Sign out**. **Expect:** back at sign-in; `/dashboard` now sends you to sign-in.

### 3.2 Welcome steps (first sign-in)
- [ ] `/welcome` asks for the privacy note, date of birth, sex and height (switch between cm and feet/inches).
- [ ] Try leaving fields blank, or a silly height. **Expect:** it refuses with a message.
- [ ] Finish. **Expect:** you land on the dashboard.

### 3.3 Inviting a friend (owner)
- [ ] **Admin → Members** (`/admin/members`): invite a test address such as `friend1@example.invalid`.
- [ ] **Expect:** the invite appears under *Invitations* with an expiry date, and an invite email arrives in Mailpit.
- [ ] In the second browser, open the invite link. Fill in email, password (twice), leaderboard alias and time zone.
- [ ] Mismatched passwords or a short password. **Expect:** refused.
- [ ] Accept. **Expect:** "Invitation accepted", then sign-in. The friend goes through `/welcome`.
- [ ] Send a second invite and **Revoke** it. **Expect:** that link no longer works.
- [ ] Opening a used invite link again. **Expect:** refused.

### 3.4 Logging readings (`/measurements/new`)
Do these as the owner **and** as the friend.
- [ ] First visit asks for **health-data consent**. **Expect:** you can't log until you agree.
- [ ] Log one of each marker:
  - [ ] **HbA1c** (mmol/mol; also answer the "flagged below range" question)
  - [ ] **Body fat** (%)
  - [ ] **Waist** (cm and inches), with first and second readings
  - [ ] **Resting heart rate** (bpm)
  - [ ] **Sleep**: fell asleep / woke up / total hours
  - [ ] **VO₂ max**: a lab or treadmill test (final speed/incline in km/h or mph), **and** a wearable estimate
  - [ ] **Weight** (kg and lb)
- [ ] Try impossible values (negative, huge, a date in the future). **Expect:** refused with a message.
- [ ] After saving, use **Add another**. **Expect:** an empty form.
- [ ] `/history`. **Expect:** every reading listed, in the units you entered.

### 3.5 Uploading evidence (`/evidence-files/new`)
- [ ] Upload a JPEG or PNG photo of a "report" and link it to one of your readings. **Expect:** "Report saved".
- [ ] Upload one not linked to a reading. **Expect:** saved.
- [ ] Try a PDF, a .txt file, or an image over 10 MB. **Expect:** refused.

### 3.6 Reviewing flagged readings (owner, `/review/evidence`)
- [ ] Switch between **Flagged** and **All**.
- [ ] Give one reading each decision: **Eligible**, **Not comparable**, **Outside scope**, **Rejected**, with a reason.
- [ ] **Expect:** it leaves the Flagged list. The friend sees the outcome on their history page.

### 3.7 Season set-up and standings (owner, `/admin/seasons`)
The Friends group has **no season yet**, so the leaderboard stays empty until this step.
- [ ] **Configurations:** save a draft (version e.g. `season-1`). Look at the marker weights, health share, minimum readings, progress gap and maintenance credit before saving.
- [ ] **Approve & freeze** it. **Expect:** status becomes *frozen* and it can't be edited.
- [ ] **New season:** name it and pick the frozen configuration. Suggested dates: baseline starts a few days ago and ends in about a week; the season starts at the same time and ends in about 2 months.
- [ ] Try nonsense dates (ends before it starts). **Expect:** "Action failed: …".
- [ ] **Activate**. **Expect:** status *active*.
- [ ] **Queue calculation**. With `pnpm local` running, the worker picks it up within about a minute. Refresh. **Expect:** a run with status *completed*.
- [ ] **Publish** the run. **Expect:** *Publication history* shows sequence 1.
- [ ] **Daily update:** the worker checks every minute and publishes the day's standings on its own, so a scheduled run appears without you queueing one.
- [ ] **Unpublish** with a reason, then publish again. **Expect:** sequence 2; the old one is kept, not overwritten.
- [ ] (At the very end of testing) **End season**. **Expect:** a final run.

### 3.8 What participants see
After a publication exists:
- [ ] **Dashboard:** your rank, with the friends just above and below you; "what to improve next"; expiring-soon markers; awards and badges; the PWA **Install** card (A only).
- [ ] If you have no counting readings. **Expect:** "You are not in the latest update" rather than a broken page.
- [ ] **Leaderboard** (`/leaderboard`): the three boards, weekly movement arrows, a last-updated label, category awards.
- [ ] **Progress** (`/progress`): reading graphs and the overall-score graph. Switch the range from 30 days to all time. Only counting readings appear.
- [ ] Click a friend's name to open their **profile** (`/participants/…`): marker scores and graphs, limited by their privacy preset.
- [ ] **Weekly streak** and streak badge after logging in consecutive weeks (easiest to see in demo B).

### 3.9 Profile and privacy (`/profile/settings`)
- [ ] Change display name, time zone, height. **Expect:** saved, and the name updates on the leaderboard.
- [ ] Upload a **profile photo**, replace it, **Remove** it. **Expect:** the friend's browser shows each change.
- [ ] Change **What friends see**, then check from the friend's browser that the profile hides or shows exactly that.
- [ ] **Withdraw** a consent. **Expect:** logging is blocked until you agree again.
- [ ] Request **deletion** with a reason. **Expect:** it appears in Admin → Data rights (3.12).

### 3.10 Disputes
- [ ] As the friend, `/disputes` → **Open a request**, once each for: *Fix one of my readings*, *Challenge a reviewer's decision*, *Not about one reading*.
- [ ] As the owner, `/admin/disputes`: **Respond** to one, **Resolve** another.
- [ ] **Expect:** the friend sees the status and the reply under *Your requests*.

### 3.11 CSV import (owner, `/admin/imports`)
- [ ] Open **Required column order**. The columns are:
  `schema_version,participant_id,source_event_id,captured_at,source_time_zone,marker,value,unit,method,device_model`
- [ ] Upload a small CSV with two good rows and one bad row (wrong column count, or an unknown participant).
- [ ] **Expect:** the good rows go in; the bad one is listed under *Failed rows* with a plain reason.
- [ ] Upload the same file again. **Expect:** no duplicates (imports are idempotent).

### 3.12 Operations and data rights (owner)
- [ ] `/admin/operations`: check *Completed but unpublished*, *Evidence exceptions*, and *Files and jobs* make sense.
- [ ] `/admin/data-rights`: open the deletion request from 3.9. Pick an outcome and give a reason.
  - Only for an account you're happy to destroy: approving erasure requires typing `ERASE_APPROVED_PARTICIPANT_DATA`. **This can't be undone.** Use the test friend, never the owner.
- [ ] Admin → Members → **Remove** the test friend. **Expect:** they can no longer sign in to the group.

### 3.13 Roles
- [ ] As the friend (participant only), open `/admin/seasons`, `/admin/members`, `/review/evidence`. **Expect:** a "… role required" message, not the page.

### 3.14 PWA: install on the PC (A only)
- [ ] With `pnpm local` running, open the app in **Chrome or Edge** and sign in.
- [ ] Dashboard → **Install** card, or the install icon at the right end of the address bar.
- [ ] **Expect:** it opens in its own window called "Health Leaderboard" with the copper icon, on the dashboard.
- [ ] Close and reopen it from the Start menu. **Expect:** still signed in.
- [ ] **Expect:** the Install card is gone after installing. Dismissing it also hides it on that device.
- [ ] **Offline:** DevTools (F12) → Application → Service workers shows `sw.js` *activated*. Network tab → set to *Offline* → reload. **Expect:** the offline page, not the browser's dinosaur.
- [ ] DevTools → Application → Cache storage. **Expect:** only `offline-v1` with `offline.html`. No health data cached.
- [ ] Uninstall: in the app window, ⋮ → *Uninstall*.

### 3.15 PWA: install on a phone (A with ngrok)
This hasn't been checked on a real phone yet, so it matters most.
- [ ] Open the **ngrok https address** on the phone. Tap past ngrok's "Visit site" warning if it appears. Sign in.
- [ ] **Android (Chrome):** tap **Install** on the dashboard card, or ⋮ → *Install app*. **Expect:** an icon on the home screen that opens full-screen without the browser bar.
- [ ] **iPhone (Safari):** Share → *Add to Home Screen*. **Expect:** the "Leaderboard" label and icon, opening full-screen.
- [ ] Check every page in 3.8 and 3.9 by eye on the small screen: nothing cut off, tables usable, buttons big enough to tap.
- [ ] Log a reading from the phone, including a photo of evidence taken with the camera.
- [ ] Turn on airplane mode and open the app. **Expect:** the offline page.

---

## 4. Automated checks

GitHub Actions doesn't run on this repo, so run these locally before any deploy:

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration   # needs Docker running
pnpm test:e2e           # Playwright browser tests
```

All must pass.

---

## 5. Things you should expect to be wrong (known issues)

- **Too many expiry warnings.** Someone who logs daily gets a new "expiring soon" notice and email almost every day. This is known and must be fixed before friends start (`docs/implementation-status.md`, open issue 1). Note it, but don't file it again.
- Email has only been tested through Mailpit, never real inboxes.
- Two scoring questions are still open (weights 20/10 vs 15/15, and the VO₂ target for men aged 50–59).

---

## 6. Cleaning up after testing

- Remove test friends: Admin → Members → **Remove**.
- Clear the demo data: `pnpm db:reset:synthetic` (demo database only).
- Mailpit: use the delete-all button at http://localhost:8025.
- Uninstall the PWA from the PC and phone if you want a clean first-install experience later.
