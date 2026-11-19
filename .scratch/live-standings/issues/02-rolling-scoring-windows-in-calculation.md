# Rolling scoring windows in the participant calculation

Status: ready-for-agent
Blocked by: 01

Spec: `../spec.md` — "Calculation", user stories 1–12, and the per-participant calculation bullet under "Testing Decisions". ADR: `docs/adr/0004-rolling-scoring-windows-and-live-standings.md`.

Do:
- The per-participant calculation (`src/domain/calculation/participant.ts`, `src/domain/evidence/windows.ts` / `selection.ts`) takes an as-of date and the evidence rules from 01 instead of a fixed current window. Each marker's current evidence comes from its own scoring window ending at the as-of date; latest qualifying evidence wins.
- Baseline uses the same rules with as-of = baseline window end (a pre-season slow test counts if still in its window then). Same test as baseline and current still earns maintenance credit.
- When the only qualifying evidence has fallen out of the window, the marker is provisional with an "expired" reason. Each marker result reports the date its used evidence expires.
- Comparability, review-by-exception, corrections, consent withdrawal and score holds unchanged. Existing calculation tests and the Tom worked example keep passing (adjust fixtures only where they assumed an endpoint window).

Keep the season endpoint fields compiling if removing them would balloon this ticket; 03 removes them.
