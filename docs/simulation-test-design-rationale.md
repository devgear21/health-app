# How the simulation test cases were designed, and why

This document explains **how** the simulation test cases were chosen and built, and **why** each one is there. Use it to defend the test design in a review. A companion document, `docs/simulation-test-scenarios.md`, describes **what** each test checks.

Short version: none of the test cases was invented at random. Each one can be traced back to a written source: the project's agreed vocabulary (`GLOSSARY.md`), the draft policy register (`docs/policy-register.md`), or the testing plan (`.scratch/simulation-run-testing/spec.md`). Each one uses a recognised testing technique that fits the risk it covers.

---

## 1. Where the test cases came from

The test cases were derived, in order, from four sources.

### Source 1: the testing plan (spec)

The plan (`.scratch/simulation-run-testing/spec.md`) set the goal: *show that a Simulation season produces correct, explainable results end to end, and show how the draft policy levers move the boards.* It named two audiences:

- **Engineers**, who need failures that point to a cause.
- **Policy owners**, who need comparison tables.

The plan listed the required scenarios, the rules that must always hold, and the policy levers to compare. Every item on those lists is covered. See the traceability table in section 4.

### Source 2: the glossary (the business rules)

`GLOSSARY.md` is the project's agreed definition of every term. Many definitions contain a **promise**, and each promise was turned into a test. For example:

| Glossary promise | Test it became |
|---|---|
| "Provisional … is never treated as a zero." | Missing-endpoint scenario, plus the "unranked people have no score" rule |
| "Maintenance credit … A high baseline on its own does not qualify." | The maintainer and high-baseline-only characters |
| "Improvement Score … is never negative." | The "improvement never negative" rule |
| "Weights of the active markers sum to 100%." | The "weights add up to 100%" rule |
| "Correction … The original and its review history are kept." | Correction scenario, plus the check that the original is still in the database |
| "Outside Scope … no target is inferred for it." | The no-profile character |
| "Calculation Run: a single, **reproducible** evaluation." | Recalculate the same data and expect identical results |
| "Publication … can be superseded, but is never overwritten." | The publish, replace and withdraw check |
| "Unranked: a participant who has no position … **together with the reasons why**." | The "every unranked person has a reason" rule |

**Why this matters for the defence:** each expectation is the project's own written rule, not the tester's opinion. Where the written rules were silent, this is stated openly (see section 3.6).

### Source 3: the policy register (the open decisions)

`docs/policy-register.md` lists the draft policy choices that haven't been approved yet. The "what if" comparison tests one lever from each row that the plan asked about:

| Register row | Draft value | What the comparison tries |
|---|---|---|
| Maintenance (OD-01/OD-09) | 25 points, "compare 0/25/50" | 0, 25 and 50 |
| Marker set (OD-02) | Six markers, "five-marker comparison" | Six vs five |
| Progress formula | Protected gap; "capped comparison G=20" | Protected vs capped |
| Sleep (OD-03) | Duration plus 80/20 consistency | Duration only vs duration plus consistency |

The register itself asks for these comparisons, so the tests answer questions that the policy owners have already asked.

### Source 4: agreed expectations from review questions

Where neither the glossary nor the register gave an answer, the expectation was agreed during review before the test was written. Example: question Q14 settled that withdrawing consent means the person's data is no longer scored. These cases are labelled in the test code as expectations set by the tester, so nobody mistakes them for written rules.

---

## 2. Design principles: the "how"

### 2.1 Test the real app, not a shortcut

The pretend participants are created **through the same steps a real person and administrator use**: invitation, consent, profile, submitting readings, review, calculation and publication. Data is not inserted straight into the database.

**Why:** a shortcut skips the real checks (consent, timing windows, review). Tests that use a shortcut can pass while the real app is broken. We found exactly this in the existing demo data, which contains invented scores the engine can't reproduce (issue 02). Going through the real steps avoids that trap.

### 2.2 Reproducible: the same seed gives the same people

The random participants come from a **seeded** generator. The same starting number always produces the same people and readings.

**Why:** a failure that can't be reproduced can't be investigated or fixed. Anyone can rerun a failing case exactly.

### 2.3 Characters with predictable answers

The 13 hand-picked characters all use the same profile: a man aged 30–39, 180 cm tall. Their readings were chosen deliberately:

- **"Healthy" values** score exactly 100 on every marker for that profile.
- **"Unhealthy" values** score clearly below the healthy band, which starts at 80.

**Why:** with fixed, known inputs, each character's correct result can be stated in advance. Changing the profile from one character to the next would add noise that hides the one thing being tested. Each character differs from the "healthy" baseline in **only one way**, which is the scenario it represents.

### 2.4 Random characters for realism

Alongside the hand-picked characters there are 18 random ones, or 30 in the larger runs. They have mixed ages, both sex categories, realistic ranges, mostly improvement and some decline.

**Why:** hand-picked cases only test what the tester thought of. Random cases catch the things nobody thought of, and they make the leaderboard crowded enough for ranks, ties and movement to mean something.

### 2.5 Realistic evidence volumes

Each person submits about the number of readings a real participant would, for example 3 VO₂ tests, blood pressure twice a day for 4 days, and 10 nights of sleep.

**Why:** the app has rules about how many readings it needs and how it chooses between them. Submitting only one reading per marker would never exercise those rules.

---

## 3. Testing techniques, and why each was chosen

Each technique below is a standard, recognised method. The reason for each choice is given.

### 3.1 Hand-calculated oracle: the "golden" case

An *oracle* is an independent way of knowing the right answer. For the golden character, the expected scores (Health 100, Improvement 43.75, Overall 83.125) were **worked out by hand from the written formulas** before the test was run.

**Why:** the other checks show that results are *consistent*. Only an oracle shows they are *correct*. The golden case sits exactly on a boundary: VO₂ starts at exactly 80% of target, the edge of the healthy band. Boundaries are where calculation mistakes usually hide.

### 3.2 Scenario testing: the 13 characters

Each character represents one real-life situation from the plan's list.

**Why:** these situations have the highest risk of unfairness: late joiners, missing data, corrections, consent, ties and outside-scope participants. Each is tested on its own, so a failure points straight to its cause.

### 3.3 Property-based testing: the golden rules

Some rules must hold *for everyone, under any settings*, for example "scores are between 0 and 100" or "ties get equal ranks". Rather than checking a handful of examples, the computer generates **many random groups combined with random policy settings** and checks every rule against every person. The tool used is *fast-check*, a standard library for this.

**Why:** examples written by hand can only cover what the author imagined. Property testing searches for a counter-example automatically. The default run is kept short so everyday testing stays fast, and a deeper run (hundreds of groups) can be requested.

### 3.4 Metamorphic testing: change the input in a way that shouldn't matter

Two checks change the input in a way that should not change the output:

- **Shuffle** the order of the readings. The result must be identical.
- **Recalculate** the same frozen data. The result must be identical.

**Why:** for a fair competition, the result must not depend on accidents such as upload order or which run you look at. Reproducibility is also a written requirement (Calculation Run in the glossary).

### 3.5 Deliberate damage: removing evidence

One check picks a random person, deletes one marker's readings from the start or the end of the season, and checks that the person becomes **Unranked with a reason**, never scored as zero.

**Why:** "never treat missing data as zero" is one of the most important fairness promises. Testing it against every marker and both windows, chosen at random, is much stronger than testing a single case.

### 3.6 Recording current behaviour where the rules are silent: the disputed reading

The rules don't say what should happen to a reading while a dispute is open. The test **records what the app does today** (it still scores the reading) and is labelled "observed", not pass or fail.

**Why:** inventing a rule and calling the app wrong would be unfair. Ignoring the case would hide it. Recording the behaviour makes the gap visible, and if the behaviour changes later, someone will notice. It is raised as a decision for policy owners.

### 3.7 One change at a time: the policy comparison

Each "what if" season changes **exactly one** setting from the draft and keeps everything else the same, including the same 43 people.

**Why:** if two settings changed at once, nobody could tell which one moved the leaderboard. This is the standard controlled-experiment approach, and it is what the plan asked for. Every comparison season is also checked against all the golden rules, so a policy option that broke a rule would be caught.

---

## 4. Traceability: every requirement and its test

| Plan requirement | Covered by | Technique |
|---|---|---|
| End-to-end run (draft, freeze, activate, submit, review, calculate, publish) | Full-season test | Scenario |
| Late joiner | `late-joiner` | Scenario |
| Outside-scope age or sex context | `no-profile` | Scenario |
| Correction mid-season | `correction`, plus the original kept in the database | Scenario |
| Disputed measurement | `disputed` | Records current behaviour |
| Missing endpoint evidence | `missing-endpoint`, plus random deletion | Scenario + deliberate damage |
| Exact ties across boards | `tie-a` / `tie-b`, plus the rank rules | Scenario + property |
| Maintenance credit qualifier vs high baseline only | `maintainer` / `high-baseline-only` | Scenario |
| Sleep shift-work case | `shift-worker` | Scenario |
| Consent withdrawn mid-season | `consent-withdrawn` | Scenario (agreed expectation, Q14) |
| Publication replaced, then withdrawn | Publication life-cycle check | Scenario |
| Improvement score ≥ 0 | Rule 2 | Property |
| Active weights sum to 100% | Rule 3 | Property |
| Equal unrounded scores get equal ranks | Rules 5 and 6 | Property |
| Provisional evidence never scored as zero | Rule 7, plus random deletion | Property + deliberate damage |
| No target inferred for outside-scope contexts | `no-profile` | Scenario |
| Corrections supersede without deleting | `correction` | Scenario |
| Same frozen inputs give the same results | Recalculation + shuffle | Metamorphic |
| Oracle cases | `golden` | Hand-calculated oracle |
| Maintenance credit 0/25/50 | Comparison | One change at a time |
| Six vs five markers | Comparison | One change at a time |
| Protected gap vs capped | Comparison | One change at a time |
| Sleep duration only vs with consistency | Comparison | One change at a time |

An extra case was added beyond the plan: **rejected evidence**. A reviewer's rejection must be respected by the scoring. It was added because review is a step in the plan's end-to-end process.

---

## 5. What was deliberately left out, and why

| Left out | Reason |
|---|---|
| Calculation crashes, retries and two calculations running at once | The plan explicitly put these out of scope. They are reported as an **untested risk**, not ignored. |
| Fixing the bugs found | The plan says to log defects, not fix them. Six were logged as tickets for triage. |
| Real participant data | Privacy. Everything is synthetic. |
| How screens look | These are scoring and records tests. Screen checks belong to the separate end-to-end browser tests. |
| Medical correctness of the rules | The scores are a game mechanic. The tests check that the app follows its rules, not that the rules are medically right. |

---

## 6. Known weak points: be ready for these questions

Being open about the limits makes the design easier to defend. These are the points a careful reviewer is likely to raise.

1. **"The plan asked for oracle checks against the old spreadsheet. Where are they?"**
   Only the golden case has an independent answer, and it was calculated by hand from the formulas, not taken from the workbook. Spreadsheet comparisons do exist elsewhere in the project (`tests/parity/`), but not inside the simulation suite. *Honest answer:* this is a gap. Adding two or three workbook cases is the obvious next step.

2. **"Your draft sleep setting doesn't match the policy register."**
   The register lists the draft sleep rule as *duration plus 80/20 consistency*, and says shift-work cases *stay provisional*. The simulation uses *duration only* as its baseline and expects the shift worker to be scored. The comparison still tests both sleep options, but the baseline and the shift-worker expectation should be brought into line with the register, or the difference explained.

3. **"The late joiner is unranked because of a missing profile, not because they were late."**
   The test confirms the late joiner is unranked, but the reason given is "scoring profile missing". A stricter test would expect a reason that names the late entry itself.

4. **"Two of your tests failed even though the scores were right."**
   True on the first run. The golden and maintainer checks failed only because the database writes "100" as "100.000000000000000000000000", and those two tests compared text instead of numbers. The scores matched the hand calculation exactly. Both tests were changed to compare numbers and rerun, and both now pass. This was a fault in how two tests were written, not in the design.

5. **"The comparison's Top 3 column is the same for every option."**
   Three characters go from unhealthy to perfect and score 100 under every option, so they always fill the top 3. The rank-movement figures and the per-person table still show the differences. A better design would leave the fixed characters out of the Top 3 summary.

6. **"How did the tests run if the calculation crashes?"**
   The background calculation had a bug that stopped any season from being scored (problem 7 in the scenarios guide). It was first patched temporarily so the tests could run, and has since been fixed in the app. The results were confirmed against the fixed code.

7. **"Why only one profile for the hand-picked characters?"**
   This was deliberate, to keep each scenario isolated (see 2.3). The random characters cover the other ages and the female sex category, and the golden rules are checked against all of them.

8. **"Two scenarios use expectations you set yourself."**
   Yes: consent withdrawal, which was agreed in review (Q14), and the disputed reading, which is recorded rather than judged. Both are labelled as such in the code. All the other expectations come directly from the glossary or the policy register.

---

## 7. Where everything is

| What | File |
|---|---|
| Testing plan | `.scratch/simulation-run-testing/spec.md` |
| The pretend group and the characters | `tests/simulation/population.ts` |
| Draft policy settings used | `tests/simulation/harness-rules.ts` |
| The golden rules | `tests/simulation/invariants.ts` |
| Golden rules across random groups | `tests/simulation/invariants.test.ts` |
| Full season and scenario checks | `tests/simulation/simulation-run.test.ts` |
| Policy comparison | `tests/simulation/policy-comparison.test.ts` |
| Bugs found | `.scratch/simulation-run-testing/issues/` |
| What each test checks (plain English) | `docs/simulation-test-scenarios.md` |
| Run the whole suite | `pnpm test:simulation` (needs Docker and the database running) |
