# Outside Scope participants show as "scoring profile missing"

Status: needs-triage

The glossary says a participant whose context no approved reference table covers is **Outside Scope**: they can't be scored, and no target is guessed for them.

- `src/server/services/scoring-profiles.ts:14-15` only accepts age bands `20-29` to `70-79` and the categories `Male`/`Female`.
- `src/domain/policies/references.ts` covers every one of those combinations.

So no profile created through the app can ever produce `vo2_reference_not_found` or `body_fat_reference_not_found`. A participant aged 80 or over, or outside the two categories, can't get a profile at all. They show as Unranked with reason `scoring_profile_missing`, which tells them to supply something they already tried to give.

Expected: such a participant can record their real context, and is shown as Unranked with an Outside Scope reason.

Found by Simulation run testing, scenario `no-profile` (`tests/simulation/simulation-run.test.ts`).
