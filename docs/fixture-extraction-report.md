# Source fixture extraction report

## Immutable source provenance

- Requirements document SHA-256: `cb488f864c99dde8fb5bf0514af750bbbee52f4f81fed18c81157f3b5f2c7fd3`
- Scoring workbook SHA-256: `70845b664bbd4c4e52f0bfd7f204da3f02d038568cf9ba1d29ed87f343ab2894`
- Live Google Sheet revision: not supplied; parity sign-off remains blocked until an approved export is obtained and hashed.

## Workbook inventory

Sheets (8): Start Here, Config, Participants, Score Inputs, Calculations, Leaderboards, Scenarios and Checks, Awards and Decisions

Distinct synthetic participant identifiers observed in shared strings: 30.

Formula cells by worksheet:

- Start Here: 6
- Config: 20
- Participants: 0
- Score Inputs: 3439
- Calculations: 450
- Leaderboards: 560
- Scenarios and Checks: 45
- Awards and Decisions: 154

A cell-provenance JSON fixture is generated at `fixtures/legacy-workbook-v1.json`. It preserves cell addresses, formula text and cached source values for the selected source ranges.

The workbook is retained unchanged. Extracted fixtures are references for tests, never runtime dependencies or sources of real-person data.
