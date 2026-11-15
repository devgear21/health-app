# Health Leaderboard: what's built, how, and how it compares to the brief

*Last updated: 15 November 2026.*

A private competition for invited friends. Each person gets a score out of 100 from six health markers, and is rewarded both for being healthy and for getting healthier. Built against the Developer Brief V1 and the Core Product Principle note (`req-docs/`).

**In short:** almost everything in the brief's Version 1 works. The main gaps are trend graphs, streaks and automatic wearable connections. Where the app differs from the brief, it's to keep things fair, private or low-effort, as the core principle note asks.

---

## 1. What a participant can do

- **Join by invitation**, agree to a short privacy note, and enter their date of birth, sex and height once.
- **Add readings** from one simple form, for any of the six markers plus body weight. Readings count straight away.
- **See the home screen:** their score, rank, movement since the last update, what to improve next, and one row per marker.
- **See the leaderboard:** one table with Health, Improvement and Overall columns. Tap a column to re-sort it.
- **See their progress:** for each marker, the baseline and current reading, the change, and the points it earned.
- **See friends' profiles,** showing only what each friend has chosen to share.
- **Attach a lab report** to a reading, which marks it **Verified**.
- **Control sharing:** score only (the default), marker scores too, or readings too.
- **Ask for a fix** to a reading, or challenge a reviewer's decision.

## 2. What the admin can do

- Invite and remove participants.
- Set scoring through a form: marker weights, the 70/30 split, maintenance points, the progress formula and the ranking rule (5 of 6). The form won't save unless the weights add up to 100%.
- Create a season (start, end, baseline and endpoint windows), run a calculation, and publish or withdraw an update.
- Review flagged readings. Only unusual readings need a look.
- Import readings from a file, which marks them Verified.

---

## 3. How the scoring works

1. **Each marker gets a score from 0 to 100** using target zones, so lower isn't always better:

   | Marker | Full points | Notes |
   |---|---|---|
   | VO₂ max | At or above the target for your age and sex | Score is your % of that target |
   | Waist-to-height | 0.49 or below | Falls to 0 at 0.70 |
   | HbA1c | 5.6% or below | %, or mmol/mol converted automatically |
   | Blood pressure | 120/80 or below | Average of a 4-day block, day 1 dropped |
   | Body fat | Inside the healthy range for your sex and age | |
   | Sleep | 7–9 hours | 80% duration, 20% how regular your bedtime and wake-up are |

2. **Current Health Score** = each marker score × its weight (25/20/15/15/15/10).
3. **Improvement Score** = how far each marker moved from baseline towards 100, weighted the same way.
   - The gain is divided by the gap to 100, or by 20 if the gap is smaller. So a small gain near the top can't look huge, and a big gain from a low start doesn't run away with it (brief §6).
   - Staying in the healthy zone all season earns a flat 25 points, so healthy people aren't punished for having nothing left to improve.
4. **Overall** = 70% Health + 30% Improvement.
5. **Ranking:** you need at least 5 of the 6 markers, and VO₂ max must be one of them. A missing marker's weight is shared across your other five, so the score is still out of 100, and you show as "5/6".
6. **Settings are frozen when a season starts.** Admin changes apply to the next season.

**Evidence needed before a marker counts:**

| Marker | Readings needed |
|---|---|
| VO₂ max | 3 wearable readings within 14 days, or 1 lab or treadmill test |
| Waist | 2 measurements within 1 cm of each other |
| Blood pressure | 4 days, 2 readings a day |
| Body fat | 3 readings with the same method |
| Sleep | 10 nights within 14 days |
| HbA1c | 1 lab result, with its context (e.g. known diabetes) |

---

## 4. Brief vs app, section by section

✅ Same as brief · 🔶 Done differently · ⏳ Not built yet

| Brief section | Status | What we did and why |
|---|---|---|
| §1–3 Six markers, weights, score out of 100 | ✅ | Exactly as written. |
| §2 Record VO₂ source; lab separate from wearable | ✅ | Every reading stores its method and device. |
| §2 Body weight recorded, not scored | ✅ | Shown to the participant only. |
| §4 Target zones, lower isn't always better | ✅ | Every marker caps at a healthy zone. |
| §4 Excessively low values reduce the score | 🔶 | Very low readings (waist ratio under 0.40, body fat under the floor, BP under 90/60) are held back from scoring instead of scored lower. **Why:** they may need medical context, and we shouldn't reward or rank them either way. |
| §4 Targets in editable tables | 🔶 | Targets are stored as data with a version number, but changing them needs a developer. **Why:** they rarely change, and a wrong edit would quietly break fairness. |
| §5–6 Improvement score, capped, aimed at the target | ✅ | See section 3, step 3. |
| §7 70/30 Overall, adjustable by admin | ✅ | Editable in the admin form. Takes effect from the next season. |
| §8 Three leaderboards | 🔶 | All three are columns of **one** table you can re-sort. **Why:** §15 shows exactly this table, and one screen is simpler. |
| §9 Seven category awards | ✅ | All seven. "Biggest improvement" means the biggest progress towards the target, not raw change, which follows §6's example. Ties share an award, and only people on the board can win. |
| §10 Seasons with baselines | ✅ | 90-day seasons with 14-day baseline and endpoint windows. |
| §10 30-day to all-time trends | ⏳ | Not built yet. The progress page has room for a graph on each marker. |
| §10 History never overwritten | ✅ | Readings are never edited. A correction is a new reading that replaces the old one. |
| §11 Verified vs self-reported | ✅ / 🔶 | Shown on the leaderboard ("✓ 4/6 verified"), home and profiles. **Difference:** attaching a report counts as verified even though nobody checks it. **Why:** lower effort, and the badge only says a report exists. |
| §12 Wearable integrations | ⏳ | Not built. Manual entry and file import work. **Why:** time. The brief says manual entry must always remain available anyway. |
| §13 Profile | 🔶 | Shows photo, alias, scores, rank, movement and awards. Age, sex, height and weight stay private. **Why:** §20 privacy wins over §13. |
| §14 Simple home screen | ✅ | Score, rank and movement, then the six markers, each with its reading, score, change and contribution. Plus "what to improve next" from §23. |
| §14 "↑ 2 this month" | 🔶 | Shows "since last update". **Why:** updates are when ranks actually change. |
| §15 Leaderboard table and movement | ✅ | Shows ↑ / ↓ / — next to each rank. |
| §16 Progress screen | ✅ / ⏳ | Baseline, current, change, % and health points earned. **Graphs not built yet.** |
| §17 Admin panel | 🔶 | Through the form: weights, split, maximum improvement, ranking rule, dates, participants. Not through the form: target ranges, accepted methods and badge rules. **Why:** same reason as §4. |
| §18 Anti-gaming | ✅ | Readings must use the same method or device to compare. Big jumps are flagged. Blood pressure is averaged. The device is recorded. There are no silent edits. |
| §19 Missing data | ✅ | Missing data is never a zero. The ranking rule is 5 of 6, and incomplete profiles show "5/6". Readings count only inside the season's windows. |
| §20 Privacy A / B / C | ✅ | Private by default, at score and rank only. |
| §21–22 Keep V1 simple | ✅ | No extra biomarkers. |
| §23 Five-second test | ✅ | Home answers my score, my rank, whether I'm improving, and what to improve next. On-screen wording is plain, with no medical jargon. |
| Core note: low friction | ✅ | Readings count immediately, and only flagged ones are reviewed. |
| Core note: streaks, personal bests | 🔶 | Personal best and other badges, yes. Streaks, no. |

---

## 5. Key choices and why

| Choice | Why |
|---|---|
| **Review by exception:** readings count now, unusual ones get checked | The core note asks for low friction. Friends shouldn't wait days for a reviewer. |
| **Rank on 5 of 6, VO₂ max required** | Missing one blood test shouldn't knock you out (§19). VO₂ max is the biggest weight, so you can't skip it. |
| **Settings frozen per season** | Changing the rules mid-season would be unfair. Admins can still change them for the next season without a developer. |
| **One lab or treadmill VO₂ test is enough, wearables need 3** | A lab test is accurate. Wearable estimates are noisy, so we use the middle of three. |
| **HbA1c of 6.5% or more, known diabetes or pregnancy isn't scored** | That needs a doctor, not a game. The brief says not to treat HbA1c as a diet score. |
| **Body fat improvement only with the same method** | Brief §18. A scale and a DEXA scan aren't comparable. |
| **Awards by progress, not raw change** | Brief §6: 30→38 should beat 55→56. |
| **Privacy defaults to score only** | Brief §20: private by default. |
| **Runs on one PC, shareable through a secure tunnel** | Cheapest and fastest for a friends' group. A guide for moving to a server is in `docs/deployment-runbook.md`. |
| **Launch checks self-confirmed by the owner** | A private, non-commercial friends' group. Recorded in `docs/adr/0002`. |

---

## 6. How it was checked

- **Automated tests:** about 280 unit tests covering the scoring rules, ranking, awards, privacy and the admin form.
- **Brief's examples:** the worked examples in the brief are tested (e.g. VO₂ 80 × 25% = 20 points, 82 × 0.7 + 70 × 0.3 = 78.4).
- **Synthetic season:** 30 synthetic people run through the real engine. Their home, leaderboard, progress, profile and admin screens were checked in a browser, and the numbers add up.
- **Not yet run:** the database and full browser test suites need a test database. Run them once before launch.

## 7. Still to do

1. Trend graphs (30-day to all-time) on the progress page.
2. Wearable connections (WHOOP, Apple Health, Garmin).
3. Streaks.
4. Editing target ranges from the admin screen.
5. Running the database and browser test suites once before friends start.
