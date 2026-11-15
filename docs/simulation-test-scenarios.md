# Simulation test scenarios: a plain-English guide

This guide explains what the simulation tests check, why each check matters, and what we found. It is written for readers who are not programmers, such as policy owners, reviewers and project leads.

The tests themselves are in `tests/simulation/`. The plan they follow is in `.scratch/simulation-run-testing/spec.md`.

---

## 1. The big picture

### What is the app?

The Health Leaderboard is a private, invitation-only competition. Over a **season** (here, three months), participants submit readings for six health **markers**:

| Marker | What it measures | Share of the score (weight) |
|---|---|---|
| VO₂ max | Aerobic fitness | 25% |
| Waist-to-height ratio | Waist size relative to height | 20% |
| HbA1c | Long-term blood sugar | 15% |
| Blood pressure | Heart and artery health | 15% |
| Body fat % | Body composition | 15% |
| Sleep | Hours slept per night | 10% |

Participants submit readings at the **start** of the season (the baseline window, 1–14 January) and again at the **end** (the endpoint window, 18–31 March). The app turns these readings into three leaderboards (**boards**):

- **Current Health**: how healthy you are at the end of the season.
- **Most Improved**: how much you improved from start to end.
- **Overall**: 70% Current Health plus 30% Improvement.

A participant who can't be scored fairly isn't given a zero. They are listed as **Unranked**, with the reasons why.

### What is a "Simulation"?

A **Simulation** is a practice season that uses draft rules. Its results never count. It lets us:

1. Check that the whole process, from typing in a reading to publishing a leaderboard, gives correct and explainable results.
2. Try out different policy choices (for example, "what if maintenance credit were 50 instead of 25?") and see how the boards change.

### What does "test" mean here?

A test is an automatic check. The computer builds a pretend group of people, runs the app's real scoring on them, and compares the result with what the rules say should happen. If they match, the test **passes**. If they don't, it **fails** and points to the problem.

No real people or real health data are used. All participants are made up.

---

## 2. The pretend group

Each test run builds a fresh group of made-up participants (31 for the full-season test, 43 for the policy comparison):

- **13 hand-picked characters.** Each one represents a tricky situation we want to check (see section 3).
- **18 random characters.** Their ages, heights and readings are randomly generated, but realistic. Most improve over the season and some get worse, as in real life.

The random generator is **seeded**: give it the same starting number and it builds exactly the same people every time. If a test fails, we can rebuild the identical group and investigate.

Each character submits a realistic set of readings in each window:

- 3 VO₂ max tests
- 2 waist measurements
- 1 HbA1c lab result
- 4 days of blood pressure, with 2 readings each day
- 3 body-fat readings
- 10 nights of sleep

The pretend people are not inserted straight into the database. They go through the **same steps a real user and administrator would**: invite, consent, create a profile, submit readings, review them, and so on. This means the test exercises the real app, not a shortcut.

---

## 3. The scenarios (the hand-picked characters)

Each character below tests one specific situation. For each, we describe the situation, what should happen, and why it matters.

### 3.1 "Golden": the hand-calculated check

- **Situation:** Every marker is perfect (100) at both the start and the end, except VO₂ max, which rises from 80 to 100.
- **What should happen:** We worked out the answer by hand beforehand:
  - Current Health = **100**
  - Improvement = 25% × 100 (VO₂ progress) + 75% × 25 (maintenance credit on the other five markers) = **43.75**
  - Overall = 70% × 100 + 30% × 43.75 = **83.125**
- **Why it matters:** This is our answer key. If the app's numbers don't match the hand calculation exactly, something in the scoring maths is wrong.

### 3.2 "Maintainer": healthy all season

- **Situation:** Inside the healthy range on every marker at both the start and the end.
- **What should happen:** They can't "improve" from 100, so they get the fixed **maintenance credit** (25 points) on every marker. Result: Health 100, Improvement 25, Overall 77.5.
- **Why it matters:** It confirms that people who are already healthy are rewarded for staying healthy, not penalised for having nothing left to improve.

### 3.3 "High baseline only": started healthy, then slipped

- **Situation:** Healthy at the start, but outside the healthy range at the end.
- **What should happen:** **No** maintenance credit. Improvement is 0. They are still ranked.
- **Why it matters:** The rules say a good start alone doesn't earn maintenance credit. You have to stay healthy at both ends.

### 3.4 "Tie A" and "Tie B": identical twins

- **Situation:** Two people with exactly the same readings.
- **What should happen:** Exactly the same scores and the **same rank on every board**. If both are joint 4th, the next person is 6th.
- **Why it matters:** Ties must be fair. Neither person should come ahead because of an accident, such as who signed up first.

### 3.5 "Late joiner"

- **Situation:** Recorded their profile (age band, sex category, height) only after the season's starting window had opened.
- **What should happen:** **Unranked**, with the reason "scoring profile missing". Not given a zero.
- **Why it matters:** The draft rule is that late entrants are left off the board rather than compared unfairly.

### 3.6 "No profile": outside scope

- **Situation:** Someone whose context (for example, aged 80 or over) isn't covered by any approved reference table, so the app can't set targets for them.
- **What should happen:** **Unranked**. No target is guessed for them.
- **Why it matters:** Guessing targets for groups the research doesn't cover would be unfair and potentially misleading.
- **Finding:** These participants currently show the reason "scoring profile missing" instead of an "outside scope" reason. See problem 5 in section 7.

### 3.7 "Correction": fixing a typo

- **Situation:** Typed a VO₂ reading wrongly (88.0, far too high), then submitted a correction.
- **What should happen:** The **corrected** reading is used. The wrong reading is **kept on record** but ignored.
- **Why it matters:** Mistakes must be fixable, and nothing is ever secretly deleted. There is always an audit trail.

### 3.8 "Disputed": a reading under question

- **Situation:** One of their readings is disputed but has been reviewed and accepted.
- **What happens today:** The reading is still scored while the dispute is open.
- **Note:** This test records current behaviour. It doesn't judge it, because the rules don't yet say what an open dispute should do. **A policy decision is needed.**

### 3.9 "Missing endpoint": no end-of-season sleep data

- **Situation:** Submitted everything except sleep at the end of the season.
- **What should happen:** **Unranked**, with the reason "sleep evidence missing". They must **never** be scored as if their sleep were zero.
- **Why it matters:** Missing data is not bad data. Scoring it as zero would unfairly punish someone for a gap in the paperwork.

### 3.10 "Shift worker"

- **Situation:** Their sleep is flagged as shift work (irregular hours).
- **What should happen:** Under the draft rule ("sleep is judged on duration only"), they are scored normally.
- **Why it matters:** It confirms that irregular sleep patterns don't accidentally exclude shift workers.

### 3.11 "Consent withdrawn"

- **Situation:** Submitted all their data, then withdrew consent for their health data to be processed, before the season ended.
- **What should happen (agreed expectation):** No longer scored. **Unranked.**
- **Why it matters:** Withdrawing consent must actually stop their data being used. This is a privacy and legal matter.
- **Finding:** We believe the app currently still scores them. See problem 6 in section 7.

### 3.12 "Rejected evidence"

- **Situation:** A reviewer rejected their starting HbA1c lab result.
- **What should happen:** The rejected reading is left out, so HbA1c has no starting value. They are **Unranked**, with the reason "HbA1c evidence missing".
- **Why it matters:** Reviewer decisions must be respected by the scoring.

### 3.13 Publishing, replacing and withdrawing a leaderboard

This isn't a character. It's a check on the life cycle of a published board:

1. Publish the leaderboard.
2. Publish an updated version that **replaces** it.
3. **Withdraw** the updated version.

- **What should happen:** The history shows "replaced" then "withdrawn". The original results are still on record.
- **Why it matters:** Participants and auditors must always be able to see what was published and when. Nothing is overwritten.

### 3.14 Same inputs, same answer

- **Situation:** Run the calculation a second time on exactly the same frozen data.
- **What should happen:** **Identical** results, down to the last decimal place.
- **Why it matters:** Results must be reproducible. If anyone challenges a result, we can recompute it and get the same answer.

---

## 4. The golden rules (invariants)

Besides the specific characters, every result is checked against a set of rules that must **always** hold, whatever the population or policy settings:

| # | Rule | In plain words |
|---|---|---|
| 1 | All scores are between 0 and 100 | No negative or impossible scores |
| 2 | Improvement is never negative | Getting worse gives you 0 improvement, not a penalty |
| 3 | Marker weights add up to exactly 100% | No marker is silently missing or counted twice |
| 4 | Overall = 70% Health + 30% Improvement | The headline score uses the published blend |
| 5 | Equal scores get equal ranks | Ties are fair |
| 6 | Ranks are correct | If 3 people score strictly higher than you, you are 4th |
| 7 | Unranked people have no score at all | Missing evidence is never turned into a zero |
| 8 | Every unranked person has at least one reason | Nobody is left off without an explanation |
| 9 | Maintenance credit only for people healthy at both ends | A good start alone doesn't qualify |
| 10 | The order data arrives in doesn't matter | Submitting Tuesday's reading before Monday's gives the same answer |

### How hard are these rules tested?

Not just once. The computer generates **dozens of different random groups** (30 people each), combines each with a random mix of policy settings, and checks every rule against every person. It also:

- **Shuffles** the order in which readings arrive, to prove the order doesn't change the result.
- **Deletes** one marker's readings at random for one person, to prove they become Unranked (with a reason) rather than getting a zero.

A deeper sweep with hundreds of groups can be run on request.

---

## 5. Policy comparison: "what if" experiments

The draft rules contain several choices that policy owners haven't finalised (see `docs/policy-register.md`). The comparison test takes **one group of 43 people** (the 13 characters plus 30 random people) and runs a separate simulated season for each option, **changing one setting at a time**:

| Experiment | Draft setting | Alternative tried |
|---|---|---|
| Maintenance credit | 25 points | 0 points, and 50 points |
| Number of markers | 6 markers | 5 markers (body fat removed and its weight shared among the other five) |
| How progress is measured | "Protected gap" (getting within 20 points of the top counts as full progress) | "Capped" progress |
| Sleep scoring | Hours slept only | Hours slept, plus 20% for how consistent the bedtimes are |

For each experiment the test writes a table showing:

- how many people are ranked
- the top 3 on the Overall and Most Improved boards
- how far people's Overall ranks moved on average compared with the draft
- who moved the most
- who changed between Ranked and Unranked

A second table lists every participant's Overall score and rank under each option, side by side.

The tables are written to `.scratch/simulation-run-testing/comparison.md` when the test runs. They let policy owners see the real effect of each decision before choosing.

---

## 6. Results (run on 12 November 2026)

### 6.1 Headline

**26 checks in total: 25 passed and 1 failed.**

- **The 1 failure is a real problem in the app:** withdrawing consent doesn't stop scoring.
- The first run had 2 more failures, but they were a fault in the tests, not the app. The scores were exactly right, but the database writes them with 24 trailing zeros ("100.000000…" instead of "100"), and the tests compared the text letter by letter. The tests were changed to compare numbers and rerun on 12 November 2026, and both now pass.

Before any of this could run, we had to get past a **blocking bug** (problem 7 in section 7). The app's background calculation crashed on every reading, so no season could ever be scored. This bug has now been **fixed** in the app (12 November 2026), and the suite was rerun against the fixed code with the same result: 25 passed, 1 failed (problem 6).

| Part | Checks | Passed | Failed |
|---|---|---|---|
| Golden rules across many random groups (section 4) | 4 | 4 | 0 |
| Full season end to end (section 3) | 15 | 14 | 1 |
| Policy comparison (section 5) | 7 | 7 | 0 |

**Coverage notes:**
- All 26 checks ran in a single run against the fixed app code, with no patch, and none were skipped (confirmed 12 November 2026). Earlier runs needed a temporary patch for problem 7, which is no longer needed.
- On the first run, one check stopped part-way through, so some of its later checks didn't run. After the test fix, every line of every check ran.
- The random-group checks ran at the default size (about 25 groups). A deeper run of hundreds of groups wasn't done.
- Only the simulation tests were run, not the project's other test suites.

### 6.2 Scenario by scenario

| Scenario | Expected | What happened | Verdict |
|---|---|---|---|
| One result per participant | 31 results | 31 results | ✅ Pass |
| Golden rules on the real run | No rule broken | No rule broken | ✅ Pass |
| 3.1 Golden (hand-calculated) | Health 100, Improvement 43.75, Overall 83.125 | Health 100, Improvement 43.75, Overall 83.125 | ✅ Pass (after the test fix) |
| 3.2 / 3.3 Maintainer and high baseline only | Maintainer: 100 / 25 / 77.5, with credit on every marker. High-baseline-only: no credit, Improvement 0 | Exactly that | ✅ Pass (after the test fix; every check in it ran) |
| 3.4 Ties | Same scores and same ranks | Both joint 12th on Overall, joint on every board | ✅ Pass |
| 3.5 Late joiner | Unranked, with a reason | Unranked, reason "scoring profile missing" | ✅ Pass (the reason doesn't mention late entry) |
| 3.6 No profile (outside scope) | Unranked, no target guessed | Unranked, reason "scoring profile missing" | ✅ Pass, but **confirms problem 5**: the wrong reason is shown |
| 3.7 Correction | Corrected reading used, original kept | Exactly that | ✅ Pass |
| 3.8 Disputed | Record what happens | The disputed reading **is still scored** | ℹ️ Recorded. Needs a policy decision. |
| 3.9 Missing endpoint | Unranked, never zero | Unranked, reason "sleep evidence missing" | ✅ Pass |
| 3.12 Rejected evidence | Rejected reading left out, Unranked | Unranked, reason "HbA1c evidence missing" | ✅ Pass |
| 3.10 Shift worker | Scored under hours-only sleep | Scored | ✅ Pass |
| **3.11 Consent withdrawn** | **Unranked** | **Ranked joint 1st** | ❌ **Fail. Confirms problem 6.** |
| 3.14 Same inputs, same answer | Identical results | Identical | ✅ Pass |
| 3.13 Publish, replace, withdraw | History kept | "replaced" then "withdrawn"; original results still on record | ✅ Pass |

### 6.3 Policy comparison results

All six policy options passed every golden rule. The full tables are in `.scratch/simulation-run-testing/comparison.md`. Here's what they show:

| Option (compared with the draft) | Effect on the boards |
|---|---|
| **Maintenance credit 0** instead of 25 | **The biggest shake-up.** Ranks moved by 1.6 places on average, and one person dropped 6 places. People who stay healthy lose out: the "maintainer" falls from 8th to 12th. |
| **Maintenance credit 50** instead of 25 | Ranks moved by about 1 place on average. Healthy people gain: the "maintainer" rises from 8th to 5th. |
| **Five markers** (body fat removed) | Ranks moved by about 1.1 places on average, but **individuals can move a lot**: one person rose 8 places. Who benefits depends on how good their body-fat score was. |
| **Capped progress** instead of protected gap | Small effect. Ranks moved by about 1 place on average, and the biggest single move was 3 places. |
| **Sleep with consistency** instead of hours only | Smallest effect on scores (0.8 places on average). **But the shift worker becomes Unranked** ("shift-work policy required"). This matches the policy register, which says shift-work cases stay provisional under this rule. |

**Hand-check of the golden person under each option:**

| Option | Overall | Check |
|---|---|---|
| Draft (credit 25) | 83.13 | ✓ |
| Credit 0 | 77.50 | 70% × 100 + 30% × 25 ✓ |
| Credit 50 | 88.75 | 70% × 100 + 30% × 62.5 ✓ |

**One weakness in the comparison:** three characters (consent-withdrawn, correction and disputed) score a perfect 100 and are joint 1st under every option. They go from unhealthy to perfectly healthy, which is the maximum possible. As a result, the "Top 3" column is the same in every row and tells us nothing. The rank-movement figures and the per-person table are the useful parts.

### 6.4 In short

- **The scoring maths is correct.** It matched the hand calculations exactly. Every golden rule held for every person under every policy option. Results are reproducible. Missing or rejected evidence is never turned into a zero.
- **One privacy failure:** withdrawn consent is ignored.
- **One blocking bug, now fixed:** the background calculation couldn't complete at all until problem 7 was fixed.
- **Two tests were fixed** to compare numbers rather than text, and now pass.

---

## 7. Problems found so far

All seven problems have tickets in `.scratch/simulation-run-testing/issues/`. Problems 1–6 are waiting for triage. Problem 7 was found during this run and is now resolved (ticket 07).

| # | Problem | Why it matters | Plain-English summary | Confirmed by this run? |
|---|---|---|---|---|
| 1 | Simulation results aren't labelled "not official" | Trust and clarity | The leaderboard and the email notices don't tell participants that practice-season results don't count. | Not tested here (screens) |
| 2 | Demo data uses made-up scores | Misleading demos | The sample data for local demos contains invented leaderboard numbers that the real scoring could never produce. | Not tested here |
| 3 | Automatic checks on code changes are broken | Quality control | The automatic check that runs on every code change looks in the wrong folder and skips all database tests. Problems like the ones in this guide aren't caught automatically. | Not tested here, but problem 7 shows the cost: a bug that blocks all scoring went unnoticed |
| 4 | Developer start-up script probably fails on Windows | Developer convenience | One helper script for developers is likely to fail on Windows computers. | Not tested here |
| 5 | "Outside scope" participants get the wrong message | Fairness and clarity | People the research tables don't cover (for example, aged 80 or over) can't record their real details. They are told their profile is missing, when the real reason is that they're outside the supported range. | ✅ **Yes** |
| 6 | Withdrawing consent doesn't stop scoring | **Privacy and legal** | If someone withdraws consent for their health data to be used, the data they already submitted is still scored and ranked. | ✅ **Yes.** They ranked joint 1st. |
| 7 | **The background calculation crashes on every run** | **Blocks all scoring** | The process that calculates the leaderboard expects dates from the database in one format and receives them in another (text). It crashes on the first reading, retries, and never finishes. No season can be scored until this is fixed. Technical detail: `src/server/jobs/calculation-worker.ts`, line 121, calls `.toISOString()` on a timestamp that the database library (Drizzle 0.45) returns as text. **Fixed 12 November 2026:** the worker now converts these timestamps before use. | ✅ **Yes.** Found by this run. |

**Problems 6 and 7 are the most serious.** Problem 7 stopped the app working at all and is now fixed. Problem 6 is a privacy and legal risk and is still open.

---

## 8. What these tests do NOT cover

To be clear about the limits:

- **Crashes and overload.** What happens if the calculation process crashes halfway, is retried, or two calculations run at once. This was deliberately left out and remains an **untested risk**.
- **Real people's data.** Everything uses made-up participants.
- **Screens and emails.** These tests check the numbers and records, not how the leaderboard looks on screen.
- **Medical accuracy.** The scores are a game mechanic, not a clinical assessment. These tests check that the app follows its own rules, not that the rules are medically right.
- **Comparison against the old spreadsheet.** The plan calls for checking a few cases against the legacy workbook. Today only the hand-calculated "golden" case does this.

---

## 9. Decisions needed from policy owners

1. **Disputed readings (3.8).** While a dispute is open, should the reading be scored, held back, or should the person be Unranked?
2. **Outside-scope participants (3.6).** Confirm that they should be able to record their real details and be shown as Unranked with an "outside scope" reason.
3. **The four "what if" levers (section 5).** Use the results in section 6.3 to choose the maintenance credit, the number of markers, the progress method and the sleep scoring method. Maintenance credit and the five-marker option move the boards the most.
4. **Shift workers under the consistency sleep rule.** Under that rule they become Unranked. Is that the intended outcome?

---

## Glossary of terms used here

- **Baseline / endpoint:** The readings window at the start and at the end of the season.
- **Board:** One of the three leaderboards (Overall, Current Health, Most Improved).
- **Correction:** A new reading that replaces an earlier wrong one. The original is kept.
- **Healthy band:** The range of marker scores that counts as "already healthy". It is used to decide maintenance credit.
- **Maintenance credit:** Fixed improvement points for staying healthy on a marker from start to end.
- **Marker:** One of the six health measures.
- **Provisional:** Evidence that can't be scored yet because something is missing or pending. It is never treated as zero.
- **Ranked / Unranked:** Whether a participant gets a position on a board. Unranked people always get a reason.
- **Seed:** The starting number for the random generator. The same seed always gives the same pretend group.
- **Snapshot:** One participant's scores, ranks and reasons from one calculation.

See `GLOSSARY.md` for the full project glossary.
