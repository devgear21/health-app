# Scoring parity report

> **Retired (ADR 0003).** Marker scores now use straight goalpost lines from `req-docs/Scoring_Methods_Comparison.pdf`, so the legacy workbook is no longer the scoring reference. The workbook parity tests and fixtures were removed; the PDF's worked example (`tests/unit/calculation/goalposts-worked-example.test.ts`) is the reference now. The rest of this report is kept for history.

## Current scope

- Source workbook is hashed and inventoried in the fixture extraction report.
- Corrected MKR-09 tests cover 5.999, 6, 6.5 and 7 hours.
- A legacy fixture explicitly proves the six-hour result differs from the workbook shortcut.
- Protected progress and exact competition ranking have independent arithmetic tests.
- A 36-case harness evaluates three progress formulas, three maintenance settings, body-fat included/excluded and combined/duration-only sleep without rewriting inputs, and independently asserts exact health, improvement and overall totals for every case.
- Property tests cover progress bounds and local monotonicity on the corrected 6-7 hour sleep segment.
- `fixtures/legacy-workbook-v1.json` preserves source cell addresses, formulas and cached values from Config, Participants, Score Inputs, Calculations and Scenarios and Checks.
- Full-workbook parity covers 337 non-discrepant marker cells, 1,056 progress/improvement formula values, 26 official participant totals, four provisional states and exact competition ranks for Overall, Current Health and Most Improved. The initial P001 slice remains as a small diagnostic fixture.

## Known intentional difference

At six hours, the legacy workbook behavior is 100 while the corrected requirements curve is 70. At 6.5 hours, the corrected value is 85. This difference is never included in a broad numeric tolerance.

## Registered differences and external sign-off

The workbook comparison records 24 cells whose values intentionally differ under corrected/draft application policy: the sleep six-to-seven-hour defect, HbA1c values requiring interpretation at or above 6.5%, and low blood-pressure exclusions. These are asserted as differences, never absorbed by tolerance. Final equivalence to the current operational sheet still requires an approved export, which has not been supplied; that is an external sign-off gate rather than a blocker to synthetic implementation.
