# Resting heart rate 30-day average

Status: resolved
Blocked by: 01

Spec: `../spec.md`: "Resting heart rate".

Do:
- Pure function `src/server/integrations/rhr-rolling.ts` (or `src/domain/`): daily values → a 30-day mean when at least 20 of the last 30 nights exist, otherwise nothing. Unit tests for the threshold, gaps and rounding.
- Daily worker step: for each participant whose RHR Marker Source is a connection, compute the mean and submit one "Wearable 30-day average" measurement through the shared ingest (`sourceEventId` `<provider>:rhr30:<participant>:<local date>`), skipped when unchanged from the last submitted value.
- Only daily values from the current Marker Source count.

## Comments

Done in `062ba59` and `e245dd2`. Pure rule: `src/domain/integrations/rhr-rolling.ts`. Daily step: `src/server/jobs/rhr-average.ts`, checked hourly by the worker while any provider is on. Decisions:
- The window is the 30 nights dated before today, so last night counts from tomorrow and the result doesn't depend on the run's hour. The mean is rounded half up to one decimal place with Decimal.
- At most one average per local day per source. A Marker Source switch may submit the new source's average the same day.
- "Unchanged" means the same provider and the same value as the last service-submitted average.
- Averages go in through `ingestComputedMeasurement`, which leaves `lastSyncedAt` alone so sync health (05) stays honest.
- For 05: a connection whose token has failed keeps producing averages from ageing nights until fewer than 20 remain, and no average checks the provider's env switch. Sync health should cover this.
