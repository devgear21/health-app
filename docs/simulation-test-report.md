# Simulation test report

| | |
|---|---|
| **Date of run** | 12 November 2026 |
| **Suite** | Simulation run testing (`tests/simulation/`) |
| **Plan** | `.scratch/simulation-run-testing/spec.md` |
| **Result** | **25 of 26 checks passed, 1 failed** |
| **Blocking defect** | Found and now fixed. The calculation worker crashed on every run (D-07). It was fixed in the app on 12 November 2026, and the full suite was rerun against the fixed code. |

Companion documents:
- `docs/simulation-test-scenarios.md`: what each test checks, in plain English.
- `docs/simulation-test-design-rationale.md`: how and why the tests were designed.

---

## 1. Summary

The scoring engine is working correctly in every case tested:

- It matches the hand calculations exactly.
- Every fairness rule held for every participant, across many random groups and every policy option.
- Results are reproducible.
- Missing or rejected evidence is never scored as zero.

Two serious problems were found. One is still open and one is fixed:

1. **Open: withdrawn consent is ignored (D-06).** A participant who withdrew consent for their health data to be processed was still scored and ranked joint 1st. This is a privacy and legal risk.
2. **Fixed: the calculation couldn't complete (D-07).** The background calculation worker crashed on the first reading of every run, so no season could be scored. The early results were obtained with a temporary patch. The defect is now fixed in the app, and run 4 confirmed the results against the fixed code.

---

## 2. Test environment

| Item | Value |
|---|---|
| Machine | Windows 11 Pro |
| Database | PostgreSQL 18 (Docker image `postgres:18-alpine`), with Mailpit for email |
| Test runner | Vitest 4.0.7 |
| Database library | Drizzle ORM 0.45.2 |
| Data | Synthetic only (`APP_DATA_MODE=synthetic`). No real participant data. |
| Command | `pnpm test:simulation` (equivalent to `vitest run --config vitest.simulation.config.ts`) |

---

## 3. What was run

| Test file | Purpose | Needs the database? | Population |
|---|---|---|---|
| `invariants.test.ts` | Checks the fairness rules across many random groups and policy settings | No | Many random groups (seeded), each with 13 fixed characters plus up to 30 random people |
| `simulation-run.test.ts` | One full Simulation season end to end, with a scenario check for each character | Yes | 31 people (13 characters + 18 random), seed 20271 |
| `policy-comparison.test.ts` | One season per policy option, changing one setting at a time | Yes | 43 people (13 characters + 30 random), seed 424242 |

### Run history

| Run | What happened |
|---|---|
| 1 (11 Nov) | The engine-only checks passed (4/4). Both database files failed during setup, because the calculation worker crashed. |
| 2 (12 Nov) | The worker crash was traced to D-07. With a temporary patch: **23 passed, 3 failed**. Two failures were a fault in the tests: they compared scores as text ("100" vs "100.000000…"). |
| 3 (12 Nov) | The two tests were fixed to compare numbers, and the end-to-end file was rerun with the temporary patch: **14 passed, 1 failed**. The patch was removed. |
| 4 (12 Nov) | D-07 was fixed in the app code. The full suite was rerun with no patch: **25 passed, 1 failed** (D-06, consent withdrawal). |

**Final position: 25 passed, 1 failed** (run 4, against the fixed code).

---

## 4. Results by check

### 4.1 Fairness rules across random groups (`invariants.test.ts`): 4 / 4 passed

| # | Check | Scale | Result |
|---|---|---|---|
| 1 | Every rule holds for every population and every draft policy setting | 25 random groups of 43, each with a random mix of the four policy settings | ✅ Pass |
| 2 | The order readings arrive in doesn't change the result | 10 groups, readings shuffled | ✅ Pass |
| 3 | Removing a marker's evidence leaves the person Unranked with a reason, never scored as zero | 15 trials, random marker and window | ✅ Pass |
| 4 | A participant who maintains every marker scores Health 100, Improvement 25, Overall 77.5 | 1 case | ✅ Pass |

The rules checked for every participant:

- Scores are between 0 and 100.
- Improvement is never negative.
- Weights sum to 100%.
- Overall = 70% Health + 30% Improvement.
- Equal scores get equal ranks, and ranks are correct.
- Unranked people have no score and at least one reason.
- Maintenance credit is given only to people inside the healthy band at both ends.

### 4.2 Full season end to end (`simulation-run.test.ts`): 14 / 15 passed

| # | Check | Expected | Actual | Result |
|---|---|---|---|---|
| 1 | One result per participant | 31 | 31 | ✅ Pass |
| 2 | Fairness rules on the real run | No rule broken | No rule broken | ✅ Pass |
| 3 | Golden participant (hand-calculated answer) | Health 100, Improvement 43.75, Overall 83.125 | Same | ✅ Pass (after the test fix) |
| 4 | Maintenance credit only when healthy at both ends | Maintainer 100 / 25 / 77.5, with credit on every marker. High-baseline-only: no credit, Improvement 0 | Same | ✅ Pass (after the test fix) |
| 5 | Tied participants | Equal scores, equal ranks on every board | Joint 12th Overall, joint on every board | ✅ Pass |
| 6 | Late joiner and no-profile participant | Unranked, with a reason | Unranked, reason "scoring profile missing" | ✅ Pass (see D-05) |
| 7 | Correction is scored and the wrong reading isn't | Corrected reading used | Corrected reading used | ✅ Pass |
| 8 | Original of a correction is kept | Still in the database | Still in the database | ✅ Pass |
| 9 | Missing end-of-season sleep evidence | Unranked, never zero | Unranked, reason "sleep evidence missing" | ✅ Pass |
| 10 | Rejected reading | Left out, participant Unranked | Unranked, reason "HbA1c evidence missing" | ✅ Pass |
| 11 | Shift-work sleep under the hours-only rule | Scored | Scored | ✅ Pass |
| **12** | **Consent withdrawn before cutoff** | **Unranked** | **Ranked joint 1st** | ❌ **Fail (D-06)** |
| 13 | Disputed reading (records behaviour only) | Record what happens | Still scored while the dispute is open | ✅ Recorded. Needs a policy decision. |
| 14 | Recalculating the same frozen data | Identical results | Identical | ✅ Pass |
| 15 | Publish, replace, then withdraw a board | History kept | "superseded" then "unpublished"; original results kept | ✅ Pass |

### 4.3 Policy comparison (`policy-comparison.test.ts`): 7 / 7 passed

| # | Check | Result |
|---|---|---|
| 1–6 | Fairness rules hold under each policy option (draft, credit 0, credit 50, five markers, capped progress, sleep with consistency) | ✅ All pass |
| 7 | Comparison tables written to `.scratch/simulation-run-testing/comparison.md` | ✅ Pass |

---

## 5. Policy comparison results

These figures use 43 participants. Each option changes one setting from the draft (protected progress, maintenance credit 25, six markers, hours-only sleep).

| Option | Ranked | Average change in Overall rank | Biggest single move | Change in who is ranked |
|---|---|---|---|---|
| Draft baseline | 39 / 43 | – | – | – |
| Maintenance credit 0 | 39 / 43 | 1.59 places | random-11 down 6 | none |
| Maintenance credit 50 | 39 / 43 | 0.97 places | maintainer up 3 | none |
| Five markers (body fat removed) | 39 / 43 | 1.13 places | random-01 up 8 | none |
| Capped progress | 39 / 43 | 0.97 places | random-05 up 3 | none |
| Sleep hours + consistency | 38 / 43 | 0.79 places | high-baseline-only up 1 | **shift-worker becomes Unranked** |

**Main observations:**

- **Maintenance credit has the biggest overall effect.** People who stay healthy are the most affected: the "maintainer" is 12th at credit 0, 8th at credit 25 and 5th at credit 50.
- **The five-marker option moves fewer people, but some by a lot.** The effect depends on each person's body-fat score.
- **Capped progress has little effect** on this population.
- **The consistency sleep rule** changes scores very little, but it makes shift workers Unranked. That matches the policy register ("shift cases stay provisional").
- **The golden participant's scores match the hand-check under each option:** 83.13 (draft), 77.50 (credit 0) and 88.75 (credit 50).

**Limitation:** three characters (consent-withdrawn, correction and disputed) score a perfect 100 and are joint 1st under every option. The "Top 3" column in the generated tables is therefore identical for every option and isn't informative.

The full per-participant table is in `.scratch/simulation-run-testing/comparison.md`.

---

## 6. Defects

D-01 to D-07 have tickets in `.scratch/simulation-run-testing/issues/`, numbered 01 to 07.

| ID | Defect | Severity | Seen in this run? |
|---|---|---|---|
| **D-07** | **Calculation worker crashes on every run.** `src/server/jobs/calculation-worker.ts:121` calls `.toISOString()` on `captured_at`/`created_at`. Drizzle 0.45 returns `timestamptz` from raw `db.execute` queries as text, not as a date, so the worker throws a TypeError, records `calculation_failed`, schedules a retry and never completes. | **Critical**: no season can be scored. **Fixed 12 Nov.** | ✅ Yes |
| **D-06** | **Withdrawn health-data consent is ignored by the calculation.** Evidence submitted before the withdrawal is still scored and ranked. | **High**: privacy and legal | ✅ Yes (check 4.2 #12) |
| D-05 | Outside-scope participants can't record their real context, and are shown "scoring profile missing" instead of an outside-scope reason | Medium | ✅ Yes (check 4.2 #6) |
| D-01 | Simulation results aren't labelled "not official" on the leaderboard or in notices | Medium | Not covered by this suite |
| D-03 | CI uses a non-existent `app/` folder and never runs the database tests | Medium. This is why D-07 wasn't caught. | Not covered by this suite |
| D-02 | Demo seed data publishes invented scores that the engine can't reproduce | Low | Not covered by this suite |
| D-04 | `pnpm dev:synthetic` probably fails on Windows | Low | Not covered by this suite |

**Test defect (fixed):** two end-to-end checks compared scores as text and failed on trailing zeros. They were changed to compare numbers in `tests/simulation/simulation-run.test.ts` and now pass.

---

## 7. Coverage and limitations

**Covered:**
- Every scenario, rule and policy option required by the plan.
- One extra scenario: rejected evidence.

**Not covered:**
- **Worker faults and concurrency** (retries, lease expiry, crashes mid-run, simultaneous runs). The plan put these out of scope, so they remain an **untested risk**.
- **Comparison with the legacy workbook.** The only independent answer is the hand-calculated golden case. Spreadsheet parity exists in `tests/parity/` but not in this suite.
- **Screens and notifications.** So D-01 isn't tested here.
- **Depth of the random-group checks.** They ran at the default size. A deeper sweep (`SIM_RUNS=500`) wasn't run.
- **The project's other test suites** (unit, integration, parity, e2e) weren't run as part of this report.

**Conditions on these results:**
- The tests' draft sleep setting (hours only, with shift workers scored) differs from the policy register's draft (hours plus consistency, with shift-work cases provisional). Both settings were compared. The baseline should be aligned with the register.
- The late joiner is Unranked, but the reason given ("scoring profile missing") doesn't mention late entry.

---

## 8. Recommendations

1. **D-07 is done.** It was fixed and confirmed by run 4. Still to do: keep the original error message in the job record, so a future failure isn't hidden behind "calculation_failed".
2. **Fix D-06** so withdrawn consent stops scoring. This is a privacy and legal priority.
3. **Fix CI (D-03)** so the database tests, including this suite, run on every change.
4. **Policy owners to decide:**
   - the four policy options, using section 5
   - how disputed readings should be treated
   - the outside-scope reason (D-05)
   - whether shift workers should be Unranked under the consistency sleep rule
5. **Improve the suite:**
   - add two or three workbook oracle cases
   - align the draft sleep baseline with the policy register
   - expect a late-entry reason for the late joiner
   - leave the fixed characters out of the Top 3 summary
   - run a deeper random sweep before any official season

---

## 9. How to reproduce

1. Start Docker Desktop, then run `docker compose up -d`.
2. Run `pnpm db:migrate`.
3. Run `pnpm test:simulation`. Defaults for every environment variable are set in `vitest.simulation.config.ts`.
4. Optional: for a deeper sweep, add `SIM_RUNS=500`.

**Expected result:** 25 passed and 1 failed (D-06, consent withdrawal), until D-06 is fixed. The run takes about 4 minutes.
