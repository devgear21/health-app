# Synthetic seed publishes made-up snapshots that the engine cannot reproduce

Status: needs-triage

`scripts/seed-synthetic.ts:56-58` inserts 30 score snapshots using formulas (`health = 94 - n`, `improvement = 88 - 1.2n`, `overall = 92 - 1.1n`, rank `n`). It also inserts a `completed` calculation run with an empty manifest. The seed creates only one measurement (participant #1, VO₂ max), so recalculating the season cannot reproduce the published board.

Impact: the "populated simulation" used for local dev and demos is not evidence that the engine works. Anyone checking the dev board against the scoring rules will see numbers the rules cannot produce.

Expected: seeded snapshots come from a real calculation run over seeded evidence. Otherwise they should be clearly marked as placeholder data.
