# Evidence rules in the scoring configuration

Status: ready-for-agent

Spec: `../spec.md` — "Evidence rules (scoring configuration)", user stories 33–39.

Do:
- Add per-marker evidence rules (minimum readings, scoring window days, waist max spread; VO₂ has a single-test window and a wearable window; resting heart rate keeps its two routes) to the scoring configuration, absorbing the overlapping evidence-policy fields. Sleep mode unchanged.
- Defaults, validation (7–180 days, min readings ≥ 1, sleep min ≤ sleep window) and reading old configurations without evidence rules as defaults, so frozen configs still validate.
- Admin scoring settings form (`src/app/admin/seasons/scoring-config-form.tsx`, `src/domain/policies/scoring-form.ts`) gains the fields, pre-filled with defaults. Device/method matching and score holds stay out of the form. Rules freeze with the config.

Not here: using the rules in the calculation (ticket 02).
