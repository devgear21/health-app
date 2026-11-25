# Rolling scoring windows in the participant calculation

Status: done
Blocked by: 01

Spec: `../spec.md` — "Calculation", user stories 1–12, and the per-participant calculation bullet under "Testing Decisions". ADR: `docs/adr/0004-rolling-scoring-windows-and-live-standings.md`.

Do:
- The per-participant calculation (`src/domain/calculation/participant.ts`, `src/domain/evidence/windows.ts` / `selection.ts`) takes an as-of date and the evidence rules from 01 instead of a fixed current window. Each marker's current evidence comes from its own scoring window ending at the as-of date; latest qualifying evidence wins.
- Baseline uses the same rules with as-of = baseline window end (a pre-season slow test counts if still in its window then). Same test as baseline and current still earns maintenance credit.
- When the only qualifying evidence has fallen out of the window, the marker is provisional with an "expired" reason. Each marker result reports the date its used evidence expires.
- Comparability, review-by-exception, corrections, consent withdrawal and score holds unchanged. Existing calculation tests and the Tom worked example keep passing (adjust fixtures only where they assumed an endpoint window).

Keep the season endpoint fields compiling if removing them would balloon this ticket; 03 removes them.

## Comments

- 2026-11-21: Done. `calculateParticipant` input drops `currentWindow` for `asOf` (YYYY-MM-DD, UTC; each marker's scoring window ends on that day inclusive) and takes `evidenceRules: EvidenceRules`; `evidencePolicy` is now just `{ sleepMode }`. Baseline uses the same rules as of the day before `baselineWindow.endExclusive`, so a pre-season slow test counts. Latest qualifying evidence wins (newest VO₂ single test vs. wearable run, latest waist pair, latest HbA1c). A marker whose evidence has left its window is provisional with reason `<marker>_evidence_expired` (trace reason e.g. `hba1c:hba1c_evidence_expired`). Every current `MarkerEvidence` carries `expiresOn` (YYYY-MM-DD): the first as-of date it stops qualifying, or on an expired marker the day it expired. HbA1c timing tolerance is no longer used. The worker uses as-of = min(cutoff day, season end). Season endpoint fields still exist and compile; ticket 03 removes them.
