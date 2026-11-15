# Evidence is reviewed by exception, not by default

The brief asks for a "small verification indicator" and warns against making the app bureaucratic, while the original build required a reviewer decision before any measurement could be scored. We decided that measurements are eligible as soon as they pass the timing and comparability checks; only flagged evidence (implausible values or changes, missing context) waits for a reviewer, and a reviewer can still reject any measurement afterwards. Provenance (self-reported, report-supported, verified import) is shown as a badge instead of acting as a gate.

## Consequences

`docs/architecture.md` still describes self-reported data as provisional until reviewed; this ADR supersedes that sentence. Anti-gaming now rests on intake flags, change flags and after-the-fact rejection, so those checks must stay strict.
