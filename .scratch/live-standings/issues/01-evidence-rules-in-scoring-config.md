# Evidence rules in the scoring configuration

Status: done

Spec: `../spec.md` — "Evidence rules (scoring configuration)", user stories 33–39.

Do:
- Add per-marker evidence rules (minimum readings, scoring window days, waist max spread; VO₂ has a single-test window and a wearable window; resting heart rate keeps its two routes) to the scoring configuration, absorbing the overlapping evidence-policy fields. Sleep mode unchanged.
- Defaults, validation (7–180 days, min readings ≥ 1, sleep min ≤ sleep window) and reading old configurations without evidence rules as defaults, so frozen configs still validate.
- Admin scoring settings form (`src/app/admin/seasons/scoring-config-form.tsx`, `src/domain/policies/scoring-form.ts`) gains the fields, pre-filled with defaults. Device/method matching and score holds stay out of the form. Rules freeze with the config.

Not here: using the rules in the calculation (ticket 02).

## Comments

- 2026-11-19: Done. New `src/domain/policies/evidence-rules.ts` (`EvidenceRules`, `WindowRule`, `defaultEvidenceRules()`, 7–180 day bounds). `scoringRulesInput` gains `evidenceRules` (validated; defaults when absent, so old frozen configs parse); `evidencePolicy` now needs only `sleepMode`, its waist/body-fat/HbA1c-tolerance fields are optional legacy. The calculation worker takes waist spread and body fat minimum from the evidence rules (HbA1c tolerance falls back to 2 days until ticket 02). Admin scoring form edits each window and minimum readings plus waist spread, pre-filled with defaults.
