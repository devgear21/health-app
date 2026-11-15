# Calculation ignores withdrawn health-data consent

Status: resolved

Agreed expectation (Simulation run testing, Q14): once a participant withdraws health-data processing consent, their evidence is no longer scored and they are Unranked.

- `src/server/services/submit-measurement.ts` checks consent only when evidence is *submitted*.
- `src/server/jobs/calculation-worker.ts:80-110` selects active participants and all their reviewed measurements, with no consent check.

So evidence submitted before the withdrawal is still processed, scored and ranked in later calculation runs.

Status of reproduction: covered by `tests/simulation/simulation-run.test.ts`, test "does not rank a participant who withdrew health-data consent before the cutoff". Not yet run; waiting on the database.

Resolved: the calculation worker reads each participant's health-data consent as of the cutoff; a withdrawal leaves them Unranked with reason `health_data_consent_withdrawn` and none of their evidence is scored. The simulation test now passes.
