import { describe, expect, it } from "vitest";

import type { MeasurementPayload } from "@/contracts/measurements";
import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";
import { checkSyncedMethod, manualEntryBreaksComparability, manualPrefill } from "@/domain/integrations/marker-source";
import { mapWhoopRecoveries, mapWhoopSleeps, type WhoopRecovery, type WhoopSleep } from "@/server/integrations/whoop/map";

import recoveryPage from "../fixtures/whoop/recovery-page.json";
import sleepPage from "../fixtures/whoop/sleep-page.json";

const sleeps = sleepPage.records as WhoopSleep[];
const recoveries = recoveryPage.records as WhoopRecovery[];

// INT-09: a WHOOP reading must score exactly as the same night typed in by hand. Values below are read off the WHOOP app
// for the fixture nights (time in bed minus time awake), the way a participant would type them.
describe("WHOOP and manual intake equivalence (INT-09)", () => {
  const typedByHand: Array<{ id: string; measurement: MeasurementPayload }> = [
    { id: "whoop:sleep:ecfc6a15-4661-442f-a9a4-f160dd7afae8", measurement: { marker: "sleep", duration: "7.25", unit: "hours", sleepDate: "2026-12-01", onsetMinute: 1410, wakeMinute: 435 } },
    { id: "whoop:sleep:5e6f7a8b-0000-4000-8000-00000000b1b1", measurement: { marker: "sleep", duration: "430.5", unit: "minutes", sleepDate: "2026-12-02", onsetMinute: 1370, wakeMinute: 400 } },
  ];

  it("maps every scored main sleep, and only those, to the same normalized value as the night typed in by hand", () => {
    const mapped = mapWhoopSleeps(sleeps);
    expect(mapped.map((item) => item.sourceRecordId)).toEqual(typedByHand.map((night) => night.id));
    mapped.forEach((item, index) => {
      const manual = typedByHand[index]!.measurement;
      expect(normalizeManualMeasurement(item.measurement)).toEqual(normalizeManualMeasurement(manual));
      expect(item.measurement).toMatchObject({ sleepDate: (manual as { sleepDate: string }).sleepDate });
    });
  });

  it("passes the server-side method check and stays comparable with a manual entry pre-filled from WHOOP", () => {
    const prefill = manualPrefill("whoop", "sleep", null);
    for (const item of mapWhoopSleeps(sleeps)) {
      expect(checkSyncedMethod("whoop", "sleep", item.method, item.deviceModel)).toBe(true);
      expect(manualEntryBreaksComparability(prefill, { method: item.method, deviceModel: item.deviceModel })).toBe(false);
    }
  });

  it("records each night's resting heart rate as WHOOP shows it, on the night's local date", () => {
    expect(mapWhoopRecoveries(recoveries, sleeps).map(({ localDate, value }) => ({ localDate, value }))).toEqual([
      { localDate: "2026-12-01", value: "54" },
      { localDate: "2026-12-02", value: "52" },
    ]);
  });
});
