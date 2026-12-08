# Health Leaderboard: the simple version

*Last updated: 8 December 2026.*

## The app in one breath

It's a friendly health competition for a small group of invited friends. Everyone gets a score out of 100. You get points for being healthy now, and extra points for getting healthier over time. There's a table that shows who's ahead, and it updates itself every day of the season.

**Where we are:** nearly everything the brief asked for is working, including live daily standings, graphs and streaks, and every automatic test passes. The one known problem that had to be fixed before friends start (too many expiry warnings) was fixed on 1 December, and the screens have now been checked on a real phone. What's left: move the app onto its own server (step by step in `docs/go-live-guide.md`) and get the client's answer on two scoring questions (section 5). The main feature still missing is linking to fitness watches.

---

## 1. What a friend can do

- Join from an invite link and enter their date of birth, sex and height once. The app checks the date of birth straight away: scores can only be worked out for ages 20 to 79, so a typo is caught there rather than leaving someone without a score.
- Type in their health numbers using one simple form.
- See their score, their place in the table, and what to work on next.
- See the table of everyone, and sort it different ways. It updates by itself every morning, with arrows showing how many places each person moved this week.
- See how much they've improved since the start.
- See a graph for each check and for their overall score, over 30 days, 90 days, 6 months, 12 months or all time.
- Keep a weekly streak going by logging at least one reading every week.
- Get one warning, in the app and by one email, before a reading stops counting: a week ahead for slow tests like HbA1c, three days ahead for checks logged every couple of weeks. The warning stays put until the check is safe again or expires, so someone who keeps logging isn't warned again and again.
- Accept or decline a place in each season when the admin adds them, from a notice on the home screen. Declining can be changed until the season ends; leaving a season can't be undone by themselves. They see everyone in a season, and who is competing, on one page.
- Add other people as friends. Friend requests show on the home screen and as a badge on the people icon at the top; the Friends page lists friends and open requests. Being friends changes nothing about what anyone can see or how anyone is scored.
- Look at friends' pages, but only what each friend agreed to share. A friend's reading graphs show only readings that count, from this season, and nothing at all if they've withdrawn consent.
- Attach a lab report to a number, which gives it a "verified" tick.
- Choose how much of their own information others can see.
- Ask for a mistake to be fixed.
- Install it on their phone like an app.

## 2. What the person running it can do

- Invite people and remove people (but not themselves, so they can't lock themselves out by mistake).
- Change how points are shared out, and how many readings each check needs and for how long they count, using a form.
- Create a season: its first and last day and its start (baseline) window.
- Build each season's roster. Nobody competes automatically: the admin adds people (or everyone at once), each person accepts or declines, and only those who accept are scored and shown on the boards. So the admin waits for the acceptances before starting the season. Someone who joins mid-season, or who left a season, is only added back by the admin.
- Nothing else is needed during a season: the scores are worked out and shown to everyone automatically every day. The admin can still work them out by hand and withdraw a bad update. After a withdrawal the automatic updates pause until the admin publishes again by hand, so a bad update can't quietly come back the next morning.
- Look at any numbers that seem strange.
- Load in numbers from a file.

---

## 3. How the score works, simply

1. **Six health checks.** Fitness (VO₂ max), waist size, blood sugar (HbA1c), resting heart rate, body fat and sleep. Some count for more than others. Fitness counts the most.
2. **Each check gets a mark out of 100**, read off a straight line between two fixed **goalposts**: a healthy level (100 points) and a very unhealthy level (0 points). Going past healthy doesn't give extra marks. Your mark never depends on how anyone else did.
3. **Health score:** how healthy you are now, from your recent readings (usually the last two weeks).
4. **Improvement score:** how much closer you got to healthy since the start of the season. People who were already healthy and stayed healthy still get a fair share, so they're not punished for having nothing to fix.
5. **Overall score:** mostly the health score, with a smaller part from improvement.
6. **To be in the table** you need at least five of the six checks, and fitness must be one of them.
7. **Rules are locked once a season starts,** so nobody can change them halfway through.
8. **One reading isn't enough** for most checks. They need a few readings, so one lucky or unlucky day doesn't decide anything.

---

## 4. The scoring rules in full, with examples

These are the rules the app uses right now, with its default settings. Every example below matches what the app would calculate.

### 4.1 The season and its windows

A season has a fixed **start window** (the *baseline window*) at its beginning, usually 14 days. The admin sets its dates when creating the season, along with the season's first and last day. There is no end window.

After that, each check is scored from a **rolling window** of recent readings that always ends today (the *scoring window*):

| Check | Window | Readings needed inside it |
|---|---|---|
| VO₂ max, lab or treadmill test | 90 days | 1 |
| VO₂ max, from a watch | 14 days | 3 from the same watch |
| Waist | 14 days | 2, no more than 1 cm apart |
| HbA1c | 90 days | 1 |
| Resting heart rate | 14 days | a watch's 30-day average, or 3 mornings by hand |
| Body fat | 14 days | 3 |
| Sleep | 14 days | 10 nights |

These are the defaults; the admin can change each window (7 to 180 days) and each number of readings in the form before a season starts.

```
Season start ── [ baseline window ] ── live standings, updated every day ───────────── Season end
                 "where you started"     your score = your readings from the last          ↑
                                         two weeks (90 days for slow tests)          final standings
```

- **Baseline readings** give your starting mark for each check. A slow test (HbA1c, a lab VO₂ test) taken shortly before the season still counts as your baseline if it's inside its 90 days when the baseline window closes.
- **Your recent readings** give your current mark. That is your **health score**, and it changes as you log new readings.
- **Improvement** compares your current mark with your baseline.
- If you have several qualifying readings, the **latest** is used.
- If the same HbA1c test is both your baseline and your current reading, and you're in the healthy band, you still get the "stayed healthy" credit (4.5).
- **Readings expire.** When a reading falls out of its window it stops counting (it stays in your history), and that check becomes missing until you log a new one. You're warned once in the app and by one email: seven days before for checks with a 90-day window, three days before for checks with a 14-day window. (A week's notice on a 14-day window would email someone logging weekly every single week, even though they're on track.) You're told in the app on the day. The email never names the check or the value. Friends see "HbA1c expired" next to your name on the table, never the number.
- **Daily update.** Every night at 02:00 UK time the app works out everyone's scores and publishes them, with no admin action. The first update is the day after the baseline window closes; until then everyone sees a "Season starting" checklist of what they still need to record. The update on the season's last day is the **final standings**; awards are decided on it.
- There's no daily email about updates; only the final standings send one.
- If the admin ends the season on its last day, the final standings are still worked out the next morning.
- The app won't let the baseline window fall outside the season or run to its last day.

### 4.2 Which readings count

- Readings count **straight away**, unless they look odd. Odd ones wait for a reviewer. A reading looks odd if:
  - the number is impossible-looking (sleep under 1 hour or over 16 hours, for example), or
  - it jumps too much from the person's last reading of the same kind: VO₂ max by more than 10, waist by more than 8 cm, HbA1c by more than 1 point, resting heart rate by more than 20 bpm, body fat by more than 6 points.
- A reviewer can still reject any reading later, and their decision always wins.
- A corrected reading **replaces** the old one, but the old one stays in the history.
- If someone withdraws their consent to health data, they get no score.
- **Body weight** can be recorded and is shown to the person, but it never counts towards any score.

### 4.3 Each check, one by one

#### VO₂ max (fitness): counts for 25%

**Readings needed:** 1 lab or treadmill test within the last 90 days, **or** 3 readings from the same watch, all within the last 14 days. With 3 watch readings, the **middle** one is used, so one weird reading can't help or hurt.

**Goalposts:** 100 points at the target for your age and sex, 0 points at zero. In other words, your VO₂ max as a % of your target, capped at 100.

| Age | Men's target | Women's target |
|---|---|---|
| 20–29 | 51.1 | 43.9 |
| 30–39 | 48.3 | 42.4 |
| 40–49 | 46.4 | 39.7 |
| 50–59 | 43.4 | 36.7 |
| 60–69 | 39.5 | 33.0 |
| 70–79 | 36.7 | 30.9 |

**Examples:**
- Woman, 34, VO₂ max 38 → 38 ÷ 42.4 = **89.6**.
- Man, 25, VO₂ max 55 → above his 51.1 target → **100** (no bonus for going over).
- Watch readings of 40, 44 and 41 → middle one is **41**.
- Watch readings of 40 and 44 only → **not counted yet** (needs 3).
- Two readings from a Garmin and one from an Apple Watch → **not counted** (devices must match).
- Treadmill test at 10 km/h on a 5% slope → the app works out a VO₂ max of **38.4** using the standard (FRIEND) treadmill formula.

#### Waist-to-height: counts for 20%

**Readings needed:** 2 waist measurements, taken the same way, no more than 1 cm apart. The app uses their average and divides by your height.

**Goalposts:** 100 points at a ratio of 0.49 or less, 0 points at 0.70 or more. Under 0.40 → **held back** (not scored, may need medical context).

**Examples (person is 180 cm tall):**
- Waist 85 cm → ratio 0.47 → **100**.
- Waist 99 cm → ratio 0.55 → **71.4**.
- Waist 117 cm → ratio 0.65 → **23.8**.
- Waist 70 cm → ratio 0.39 → **held back**.
- Measurements of 85.0 and 85.6 cm → average 85.3 cm, **counted**.
- Measurements of 85 and 86.5 cm → 1.5 cm apart → **not counted**, measure again.

#### HbA1c (blood sugar): counts for 15%

**Readings needed:** 1 lab or home-kit result from the last 90 days. If there's more than one, the latest is used. The person also confirms some context: was it inside the lab's normal range, is it reliable, do they have known diabetes, are they pregnant.

**Goalposts:** 100 points at 5.6% or less, 0 points at 7.6%. That works out as **5 points lost for every 0.1% above 5.6**.
- 6.5% or more → **held back** (this needs a doctor, not a game).
- Known diabetes, pregnancy, result outside the lab's range, or reliability not confirmed → **held back**.
- Results in mmol/mol are converted to % automatically.

**Examples:**
- 5.4% → **100**.
- 5.9% → **85**.
- 6.2% → **70**.
- 6.6% → **held back**.
- 40 mmol/mol → converted to about 5.8% → **89.4**.
- 5.5% but the person has known diabetes → **held back**.

#### Resting heart rate: counts for 15%

This replaced blood pressure (see section 5). Blood pressure is no longer recorded at all.

**Readings needed:** either a watch's **30-day average** (one reading is enough, because the watch has already smoothed it), **or** a pulse taken by hand on waking on **at least 3 different mornings**. With hand readings the **middle** value is used, and only the first reading of each morning counts.

**Goalposts:** 100 points at 60 bpm or less, 0 points at 100 bpm or more.

**Examples:**
- 58 bpm → **100**.
- 68 bpm → **80**.
- 72 bpm → **70**.
- 80 bpm → **50**.
- 105 bpm → **0**.
- Hand readings of 64, 70 and 66 on three mornings → middle one is **66** → **85**.
- Hand readings on only 2 mornings → **not counted yet**.

#### Body fat: counts for 15%

**Readings needed:** 3 readings with the same method, the same device and the same conditions (for example, morning before eating). The app uses their average.

**Goalposts:** based on your age and sex. 100 points up to the healthy level, 0 points at 12 percentage points above it.

| | Too low (held back) | Full marks up to | 0 points at |
|---|---|---|---|
| Men 20–39 | under 8% | 20% | 32% |
| Men 40–59 | under 11% | 22% | 34% |
| Men 60–79 | under 13% | 25% | 37% |
| Women 20–39 | under 21% | 33% | 45% |
| Women 40–59 | under 23% | 34% | 46% |
| Women 60–79 | under 24% | 36% | 48% |

**Examples (man, 30):**
- 15% → **100**.
- 22.5% → **79.2**.
- 26% → **50**.
- 30% → **16.7**.
- 33% → **0**.
- 6% → **held back**.
- Two readings on a smart scale and one at the gym → **not counted** (must match).

#### Sleep: counts for 10%

**Readings needed:** at least 10 different nights within 14 days, each with how long you slept plus bedtime and wake-up time.

**Score has two parts:**

1. **How long you sleep (80%).** Each night gets a mark, then they're averaged. Too little and too much both lose points: 100 points from 7 to 9 hours, sliding to 0 at 4 hours on the short side and at 12 hours on the long side.

   | Hours | 4 or less | 5 | 6 | 6.5 | 7 to 9 | 10 | 12 or more |
   |---|---|---|---|---|---|---|---|
   | Mark | 0 | 33.3 | 66.7 | 83.3 | 100 | 66.7 | 0 |

2. **How regular you are (20%).** How much your bedtime and wake-up time wobble from night to night. Wobbling by about half an hour or less is perfect. Wobbling by 2 hours or more scores nothing.

The final sleep mark = the duration mark, reduced by up to 20% if your times are irregular.

**Examples:**
- 8 hours every night, same bedtime every night → **100**.
- 6.5 hours every night, same bedtime → **83.3**.
- 8 hours every night, but bedtime wobbles by about 75 minutes → regularity is 50 → **90**.
- Only 8 nights logged → **not counted yet**.
- Shift worker → **not counted** (needs a special rule first).

### 4.4 Health score (how healthy you are now)

Each check's current mark (from its rolling window) × its weight, added up.

**Example:**

| Check | Mark | Weight | Points |
|---|---|---|---|
| VO₂ max | 90 | 25% | 22.5 |
| Waist-to-height | 100 | 20% | 20 |
| HbA1c | 85 | 15% | 12.75 |
| Resting heart rate | 75 | 15% | 11.25 |
| Body fat | 75 | 15% | 11.25 |
| Sleep | 90 | 10% | 9 |
| **Health score** | | | **86.75** |

### 4.5 Improvement score (how much healthier you got)

For each check:

> **Progress = how much you went up ÷ how far you had left to go to 100**
> (if you had less than 20 left to go, divide by 20 instead)

Going down scores 0, never negative. Progress can't go above 100.

**Examples:**
- 30 → 38: 8 ÷ 70 = **11.4**.
- 55 → 56: 1 ÷ 45 = **2.2**. (So a big jump from a low start beats a tiny step from the middle, as the brief asks.)
- 60 → 80: 20 ÷ 40 = **50**.
- 90 → 95: only 10 left to go, so 5 ÷ 20 = **25**. (Stops a tiny step near the top looking huge.)
- 80 → 70: went down → **0**.

**The "stayed healthy" bonus:** if a check was **80 or above at both the start and now**, it gets at least **25** improvement points, even if it didn't move. If real progress is bigger, the bigger one is used.
- 95 → 95: progress 0, but stayed healthy → **25**.
- 85 → 92: progress 7 ÷ 20 = 35, which beats 25 → **35**.
- 70 → 85: started below 80, so no bonus. Progress 15 ÷ 30 → **50**.

Then the same weights are applied.

**Example (same person as above, with their start-of-season marks):**

| Check | Start → End | Progress | Weight | Points |
|---|---|---|---|---|
| VO₂ max | 80 → 90 | 10 ÷ 20 = 50 | 25% | 12.5 |
| Waist-to-height | 100 → 100 | 0, but stayed healthy → 25 | 20% | 5 |
| HbA1c | 85 → 85 | 0, but stayed healthy → 25 | 15% | 3.75 |
| Resting heart rate | 60 → 75 | 15 ÷ 40 = 37.5 | 15% | 5.63 |
| Body fat | 50 → 75 | 25 ÷ 50 = 50 | 15% | 7.5 |
| Sleep | 70 → 90 | 20 ÷ 30 = 66.7 | 10% | 6.67 |
| **Improvement score** | | | | **41.04** |

### 4.6 Overall score

> **Overall = 70% of Health + 30% of Improvement**

**Example:** 70% × 86.75 + 30% × 41.04 = 60.73 + 12.31 = **73.04**.

### 4.7 Missing checks

- A check counts as **missing** if it doesn't have enough readings in the baseline window **or** in its rolling window now (including when its readings have expired), if it was held back, or if the baseline and current readings were taken differently (a smart scale at the start and a gym scan now, for example).
- A missing check isn't permanent: it counts again as soon as enough new readings are logged, at the next daily update.
- **Missing 1 check (not VO₂ max):** you're still ranked. The missing check's weight is shared among the other five, in proportion. You show as **"5/6"**.
  - Example: missing HbA1c (15%). The other five add up to 85%, so each is scaled up to make 100%. VO₂ max becomes 29.4%, waist 23.5%, resting heart rate 17.6%, body fat 17.6% and sleep 11.8%. Using the marks above, the health score becomes **87.06**.
- **Missing VO₂ max:** not ranked, even with the other five.
- **Missing 2 or more:** not ranked.
- Missing data is **never** counted as zero.
- Someone who joins after the baseline window has closed has no starting point, so they aren't ranked that season.
- Next to an unranked or 5/6 friend the table says why, for example "HbA1c expired", but never shows a value.

### 4.8 Ranking

- Highest overall score is 1st.
- Equal scores share a place. Example: two people tied for 3rd are both **3rd**, and the next person is **5th**.
- The Health and Improvement columns are ranked the same way, on their own scores.
- Each place has an arrow showing how many places the person moved **this week**, compared with the update from seven days earlier (or the earliest one, in a season's first week).
- The table and home screen say when they were last updated, for example "Updated today at 02:05".

### 4.9 Awards (the brief's seven)

| Award | Who wins |
|---|---|
| Biggest VO₂ max improvement | Biggest VO₂ max progress |
| Biggest body composition improvement | Biggest body fat progress |
| Biggest waist improvement | Biggest waist-to-height progress |
| Biggest metabolic health improvement | Biggest HbA1c progress |
| Best sleep/recovery improvement | Biggest sleep progress |
| Most improved overall | 1st on the Improvement column |
| Highest current health score | 1st on the Health column |

- "Progress" means the progress number from 4.5, not the raw change. Example: 30 → 38 (progress 11.4) beats 55 → 60 (progress 11.1).
- Only people who are ranked can win.
- Ties share the award.
- If nobody improved at all on a check, that award isn't given.
- During the season each award names its **current holder**; it becomes final with the final standings on the last day.

### 4.10 Badges

- **Verified completion:** all six checks counted, at the start and now.
- **Personal best:** your overall score is higher than every earlier update this season.
- **Maintenance badge** (per check): stayed at 80 or above from the start until now.
- **Achievement badge** (per check): scored 90 or more on that check.
- **Weekly streak:** how many weeks in a row (Monday to Sunday) you've logged at least one reading. The current week counts once you log, and never breaks the streak before it's over. Rejected readings don't count; a corrected reading still counts in the week it was first logged, so fixing an old mistake never breaks a streak. Badges never give points.

### 4.11 What the admin can change

From the admin form, for the **next** season: the weights (must add up to 100%), the 70/30 split, the "stayed healthy" bonus (25), the "divide by at least" number (20), how progress is worked out, the ranking rule (5 of 6, VO₂ max required), and each check's evidence rule: how many readings it needs, how long its window is (7 to 180 days) and, for waist, how far apart the two measurements may be. The weekly streak badge can be switched off. Device and method matching, the medical "held back" rules, the goalposts and the age/sex tables above need a developer to change.

---

## 5. Brief vs app

**Done exactly as the brief asked:**
the six checks' weights, marks out of 100, healthy ranges, the improvement score, the overall score, the seven awards, seasons with a start window, a leaderboard that updates itself "without requiring any action" (the Core Product Principle note), places moving during the season, a graph per check with 30-day to all-time ranges, streaks, keeping old readings safe, verified ticks, the home screen, the leaderboard, the progress screen, stopping cheating, handling missing numbers, privacy settings, and keeping it simple.

**Done differently, and why:**

| What | Brief | App | Why |
|---|---|---|---|
| Blood pressure | A check, worth 15% | Replaced by **resting heart rate**, worth 15% | The *Scoring Methods Comparison* document (18 Nov) lists resting heart rate. It's also far easier to record: a watch figure or a pulse on waking, instead of 4 days of cuff readings. |
| How a number becomes a mark | Not spelled out | Straight goalposts | The *Scoring Methods Comparison* document recommends goalposts. Of the six methods it compares, only goalposts work for all six checks with the data we have, and your mark never depends on anyone else. |
| Very low numbers | Marked down | Held back from the score | They might be a medical matter, so we don't score them at all |
| Healthy ranges and goalposts | Admin-editable | Only a developer can change them | They almost never change, and a wrong edit would make it unfair |
| Three leaderboards | Three boards | One table you can sort three ways | The brief's own picture shows one table, and it's simpler |
| Verified tick | Checked evidence | Given when a report is attached, without anyone checking it | Less work for everyone; the tick just means "there's a report" |
| Checking readings | Review readings | Readings count straight away; only odd ones get a look | The Core Product Principle note asks for low effort |
| Profile page | Show profile details | Age, height and weight stay hidden | The brief's privacy section comes first |
| "Moved up this month" | Monthly movement | **Done**, as "this week": arrows compare with the update seven days earlier | Scores update every day, so a week is long enough to mean something and short enough to feel live |
| End of season | A final result | The final standings are simply the last day's daily update | No surprise jump at the end |
| Streaks | A reward | **Done**: a weekly streak badge, never points | Weekly, not daily, so nobody is pushed to log every day |

**Two places where the client's documents disagree.** These need his decision. They aren't mistakes.

| Question | Developer Brief | Scoring Methods Comparison | App today |
|---|---|---|---|
| HbA1c and body fat weights | 15% and 15% | 20% and 10% | 15% and 15% (the Brief). Can be changed in the admin form for the next season. |
| VO₂ max target for a man in his 50s | not given | 36.41 in the "Tom" example | 43.4, from the app's age/sex table |

The app reproduces the document's "Tom" example exactly (Current Health Score **71.4**) when it uses the document's 20/10 weights. With the Brief's 15/15 weights, Tom would score **69.7**.

**Not built yet:** linking fitness watches and apps, phone notifications, and changing goalposts from the admin screen.

---

## 6. How we know it works

- **Automatic checks:** 514 small tests that check the scoring maths, the rolling windows and expiry, the expiry warnings, the daily schedule, the table and its arrows, the awards, streaks, graphs and privacy. They all pass (3 December).
- **Bigger tests against a real database:** 57 tests that go through the app's real database: invitations and joining, saving readings, consent, evidence files and their review, requests for fixes, data deletion and the daily update. They all pass (27 November).
- **Every screen loads:** an automated browser signed in as the tester and opened all 200 pages it could reach (home, table, every friend's page, progress, history, forms, admin), with no errors.
- **The documents' own sums:** every worked example in the brief and the "Tom" example in the Scoring Methods Comparison are written into tests, and give the same answers.
- **Pretend season:** 30 pretend people enter readings through the app itself. The pretend season is dated so its baseline window has closed, everyone has logged daily for the last few weeks, and the daily update is replayed for the past nine days, so the table has arrows, the graphs have history, the tester has a streak and an HbA1c test about to expire. The pretend season was loaded on 23 November and produced what it should: 10 daily updates, a streak badge for everyone and the tester's HbA1c warning.
- **Two code reviews** of the live standings work found and fixed, among other things: arrows and the score graph that would never have shown more than one update, friends' graphs showing rejected readings, and the final standings being skipped if the season was ended on its last day.
- **A bug hunt (24–26 November)** found and fixed 20 problems. The ones a friend could have noticed:
  - VO₂ max and waist now score from the latest set of readings that qualifies on its own.
  - Sleep only counts when every night was recorded the same way.
  - "Most improved overall" isn't given when nobody improved.
  - Once someone withdraws consent, reviewers can no longer open their uploaded reports.
  - Loading numbers from a file now rejects impossible values and wrong units.
  - Season and sleep dates must be real calendar dates.
  - The 6- and 12-month graphs no longer break at the end of a short month.
- **Guard rails:** every commit now runs the type checks, the style checks and the small tests first, so a broken change can't be saved by accident.
- **Fixed: too many expiry warnings (1 December).** Found when the pretend season was loaded. Each new reading used to count as a new warning, so someone logging daily was warned almost every day. Now each check has at most one warning, which stays until the check is safe again or expires. In the pretend season, warnings for 30 people over 10 days went from 748 to 60, and the tester's home screen from about 25 notices to 3.
- **Checked on a real phone (2 December).** An iPhone test found two layout problems, both fixed: the admin screens ran off the right edge, and the check icons and member initials were almost invisible in the light theme.
- **Two small safety catches added:** an admin can't remove themselves, and a date of birth outside the ages the scoring tables cover (20 to 79) is refused when it's entered.
- **Not checked yet:** emails reaching real inboxes (so far they've only been caught by a local test mailbox). That's part of the go-live check in `docs/go-live-guide.md`.

## 7. Still to do

**Before friends start:**

1. A decision from the client on the two disagreements in section 5. If none arrives, the app starts with the Brief's numbers, and we say so.
2. Move the app onto its own server with a proper web address and secure connection, take a backup and prove it restores, then send a real invite and check the email arrives. Every step is in `docs/go-live-guide.md` (your own server), `docs/render-brevo-guide.md` (Render), `docs/oracle-cloud-guide.md` (Oracle Cloud's free tier) or `docs/google-cloud-guide.md` (Google Cloud).
3. Decide on three small open issues found by the bug hunt and the test runs. Each is either fixed first or left for after launch.

**After launch:**

4. Linking fitness watches and apps. `docs/wearable-integration-guide.md` plans how WHOOP and Apple Watch could be linked; none of it is built yet.
5. Changing goalposts and healthy ranges from the admin screen.

---

## 8. Meeting prep: mock Q&A (not for the client)

**Remove this section before sending the document to the client.**

### Ground rules

- **If you don't know, say so.** "Good question. I'd rather give you the exact rule than guess. I'll confirm today." Then write it down.
- **Bring it back to what he cares about:** is it fair, is it private, is it easy to use.
- **Don't guess numbers.** Every rule and example is in section 4.
- **Don't promise dates on the spot.**
- **Raise the two disagreements in section 5 yourself.** It shows you're in control.

### About the windows

**Q: How do the windows work now?**
> There's one fixed window at the start of the season, the baseline: that's where you started. After that, each check is scored from your recent readings: the last 14 days, or 90 days for slow tests like HbA1c or a lab fitness test. So your score moves all season, and your improvement is how far you've come from your baseline to now. The admin only sets the season's dates and its baseline window.

**Q: Why a window of two weeks, not a single day?**
> Most checks need several readings: three watch readings for VO₂ max, ten nights of sleep, three body fat readings, three mornings of heart rate. One good or bad day can't decide anything.

**Q: So if I go for a run in the middle of the season and log it, does anything happen?**
> Yes. It counts towards your score at the next morning's update, and it shows on your graph straight away.

**Q: Who presses the button to update the table?**
> Nobody. Every night at 02:00 the app works everyone's scores out and publishes them. The table says when it was last updated, and arrows show who moved this week. The update on the last day is the final result. If an update is ever wrong, the admin can withdraw it, and the automatic updates pause until they publish again by hand.

**Q: What happens if I stop logging?**
> Each reading counts for its window, then expires. A few days before (a week for slow tests like HbA1c), you get one notice in the app and one email telling you to sign in; the email never says which check or the number. If it expires, that check is missing until you log again, and your friends see, say, "HbA1c expired" next to your name, never your value.

**Q: Do I need a blood test every two weeks?**
> No. HbA1c and lab or treadmill fitness tests count for 90 days, so one test lasts most of a season. One taken shortly before the season can even be your starting point.

**Q: What if someone misses the baseline window?**
> Then that check has no starting point, so it counts as missing. If it's only one check and not VO₂ max, they're still ranked on 5 of 6. If it's VO₂ max, or two or more checks, they're not ranked this season. They're never given a zero.

**Q: What if someone joins halfway through?**
> They're only in the season if the admin adds them to its roster and they accept. Even then they can't be ranked this season because they have no starting point. They take part properly from the next season.

**Q: Is everyone in every season automatically?**
> No. For each season the admin adds people to its roster and each person accepts or declines. Only people who accepted are scored and shown on the table. Anyone who'd rather sit a season out can decline and still log readings, which count in later seasons.

**Q: What do people see before the first update?**
> During the baseline window there's no table yet. Everyone sees a "Season starting" checklist of the readings they still need. The live table appears the morning after the baseline window closes.

### About the scoring

**Q: Where's blood pressure? It was in my brief.**
> Your Scoring Methods Comparison document lists resting heart rate in its place, at the same 15% weight, so we followed that. It's also far easier for people: a watch gives a 30-day figure, or you take your pulse on three mornings. Blood pressure needed four days of cuff readings. If you want blood pressure back, it's a change we'd make for a future season.

**Q: How does a number become a score out of 100?**
> Each check has two goalposts: a healthy level worth 100 and a very unhealthy level worth 0. Your number sits on a straight line between them. Resting heart rate, for example, is 100 points at 60 bpm and 0 at 100 bpm, so 80 bpm gets 50. That's the method your comparison document recommended.

**Q: Why goalposts and not, say, ranking people against each other?**
> With goalposts, your score only depends on you. If your friend gets fitter, your score doesn't drop. Every real improvement earns points. And it's the only method from the document that works for all six checks with the data we have.

**Q: Your document says Tom scores 71.4. Does the app agree?**
> Yes, exactly, using the document's weights. But the document and the Brief give different weights for HbA1c and body fat: 20/10 against 15/15. The app uses the Brief's 15/15 today, which would give Tom 69.7. Which do you want? It's one change in the admin form for the next season. *(Then also mention the VO₂ target for Tom: 36.41 in the document, 43.4 in the app.)*

**Q: Why is VO₂ max compulsory?**
> It's the biggest weight, 25%, and the best single sign of fitness. If it were optional, people could skip the hardest test and still win.

**Q: Why can someone who's already healthy still score improvement points?**
> If you're at 80 or above at both the start and the end, you get a fixed 25 improvement points for staying healthy. Otherwise the fittest people would be punished for having nothing left to fix.

**Q: Isn't it easy to look improved by going from 95 to 98?**
> No. Near the top, progress is divided by at least 20, so a 3-point step at 95 is worth 15, not 60.

**Q: What does "held back" mean?**
> Some numbers point to a medical matter, not a game: HbA1c of 6.5% or more, diabetes, pregnancy, very low body fat, a very small waist. The app doesn't score those at all. It doesn't rank people on medical conditions.

**Q: Is this medically accurate?**
> It's a game informed by research, not a medical assessment. The targets come from published reference values, but the score isn't a diagnosis, and the app says so.

### About fairness and cheating

**Q: Can someone cheat?**
> It's hard. Most checks need several readings. Baseline and current readings must use the same method and device. Big sudden jumps are flagged for a reviewer. Every reading records how it was taken. Nothing can be quietly edited.

**Q: What does the "verified" tick mean?**
> That a lab or medical report is attached. Nobody checks the report itself; the tick just means there is one. Readings loaded from a file are verified too.

**Q: Do readings have to wait to be approved?**
> No, they count straight away. Only odd-looking ones get a second look, which is what your Core Product Principle note asked for.

**Q: What if someone enters a wrong number?**
> They ask for a fix. The fix is saved as a new reading that replaces the old one, and the old one stays in the history.

**Q: Can I change the rules mid-season?**
> No, the rules lock when the season starts so nobody's score changes underneath them. You can change weights, the 70/30 split and each check's readings and window length from the admin form for the next season.

**Q: Why a weekly streak and not a daily one?**
> Nobody needs to measure every day, and a daily streak would push people to. One reading a week keeps it going. It's a badge only; it never adds points.

### About privacy and data

**Q: Is the health data safe? Who can see what?**
> Only invited people can sign in. Everyone starts fully private, showing only their score and place. Each person chooses whether to also share their marks or their readings. Age, height and weight are never shown to others. Uploaded reports are only visible to the owner and reviewers, and every time someone opens one, it's recorded.

**Q: What's on people's phones?**
> Nothing health-related. The installed app only stores an "offline" page; all the data stays on the server.

**Q: What if someone wants out?**
> They can withdraw consent. They stop being scored, and they can ask for their data to be deleted.

### About how it was built

**Q: How did you build it?**
> It's a website that works on phones and computers, and you can install it like an app. Behind it is a database that safely stores everyone's readings. The scoring rules live in their own separate part of the code, so we could test them on their own very carefully.

**Q: What's it built with?** *(only if he wants the technical names)*
> Next.js and React for the website, TypeScript as the language, PostgreSQL for the database, Better Auth for logins. Tests use Vitest and Playwright.

**Q: Did you use AI to build it?**
> Answer honestly: yes, it was built with AI-assisted development. What matters is that every scoring rule is covered by automated tests, including the worked examples from his own documents.

**Q: How do you know the scores are right?**
> We put every worked example from the brief and the Tom example from the comparison document into automatic tests, and they all give the same answers. Over 550 automatic tests pass, including ones that go through the real database. We also ran a full pretend season with 30 pretend people, opened every screen automatically, and ran a bug hunt that found and fixed 20 problems before anyone used it.

**Q: Where does it run?**
> On its own small rented server, with its own web address and a secure connection. That's cheap and plenty for a small group of friends. There are written step-by-step guides for setting it up on a rented server, on Render, or on Oracle Cloud's free tier.

**Q: What if the server breaks?**
> The data is backed up, encrypted, every night. Before friends start, we take a backup and prove it restores properly; the app won't even switch on for real data until that check has been recorded.

### About what's missing

**Q: Why isn't X built yet?**
> We finished the parts that make the competition fair and working first, then the live daily table, graphs and streaks. Watch linking is next.

**Q: Can it connect to Apple Watch, Garmin or WHOOP?**
> Not yet. People type numbers in, or we load them from a file. The brief says typing numbers in must always be possible anyway, so that part is done.

**Q: How long would the missing parts take?**
> "Let me check and come back to you." Don't give a date in the meeting.

### Questions to ask him

1. HbA1c 20% and body fat 10% (comparison document), or 15% and 15% (Brief)?
2. Which VO₂ max target table should we use? The document's Tom example uses 36.41; the app uses 43.4 for men aged 50–59.
3. Is he happy with resting heart rate replacing blood pressure?
4. Which watch or app should we link first: Apple Health, Garmin or WHOOP?
5. When should the first real season start, how long should the baseline window be, and are the default windows (14 days; 90 days for HbA1c and lab fitness tests) right for the group?
