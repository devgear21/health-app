import type { MeasurementPayload } from "@/contracts/measurements";

/** One provider-neutral measurement from a provider adapter. `sourceRecordId` must be stable per provider record. */
export type SyncedMeasurement = {
  sourceRecordId: string;
  measurement: MeasurementPayload;
  capturedAt: string;
  method: string;
  deviceModel: string;
  /** Raw provider details worth keeping, such as the Apple source name. Stored, never scored. */
  sourcePayload?: Record<string, unknown>;
};

/** One raw per-night value (resting heart rate) that feeds a computed measurement. Not scored evidence. */
export type SyncedDailyValue = {
  metric: "resting_heart_rate";
  /** The participant's local calendar date of the night, YYYY-MM-DD. */
  localDate: string;
  value: string;
  sourceRecordId: string;
  sourcePayload: Record<string, unknown>;
};
