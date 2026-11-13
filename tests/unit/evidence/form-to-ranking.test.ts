import { describe, expect, it } from "vitest";

import { submissions, type Marker } from "@/app/measurements/new/form-entries";
import { submitMeasurementInput } from "@/contracts/measurements";
import { calculateParticipant, type CalculationMeasurement } from "@/domain/calculation/participant";
import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";
import type { ScoringConfig } from "@/domain/policies/config";

import { draftRules } from "../../simulation/harness-rules";

// Everything a participant enters through the measurement form must be able to produce a ranked score.
function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const day = (start: string, offset: number) => new Date(Date.parse(`${start}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

function windowEntries(start: string, improved: boolean): Array<[Marker, FormData]> {
  const entries: Array<[Marker, FormData]> = [
    ["vo2_max", form({ method: "Treadmill test (FRIEND)", speed: improved ? "12" : "11", speedUnit: "km/h", grade: "2", capturedAt: `${day(start, 1)}T12:00` })],
    ["waist_circumference", form({ method: "Tape measure (standard protocol)", value: improved ? "84" : "88", value2: improved ? "84.5" : "88.4", unit: "cm", capturedAt: `${day(start, 1)}T12:00` })],
    ["hba1c", form({ method: "Laboratory test", value: improved ? "5.5" : "5.9", unit: "%", flaggedLow: "no", capturedAt: `${day(start, 2)}T12:00` })],
  ];
  for (let offset = 0; offset < 4; offset++) entries.push(["blood_pressure", form({ method: "Upper-arm cuff", systolic: "128", diastolic: "82", systolic2: "126", diastolic2: "80", capturedAt: `${day(start, offset)}T12:00` })]);
  for (let offset = 0; offset < 3; offset++) entries.push(["body_fat", form({ method: "BIA / smart scale", value: improved ? "26" : "28", conditionKey: "morning_fasted", capturedAt: `${day(start, offset)}T12:00` })]);
  entries.push(["body_weight", form({ method: "Scale", value: improved ? "150" : "160", unit: "lb", capturedAt: `${day(start, 1)}T12:00` })]);
  for (let offset = 1; offset <= 10; offset++) entries.push(["sleep", form({ method: "Wearable", wakeDate: day(start, offset), asleepAt: "23:15", wokeAt: "07:00" })]);
  return entries;
}

function toCalculationMeasurements(entries: Array<[Marker, FormData]>): CalculationMeasurement[] {
  return entries.flatMap(([marker, data]) => submissions(data, marker)).map((entry, index) => {
    const input = submitMeasurementInput.parse({ ...entry, sourceTimeZone: "Europe/London", sourceEventId: `event-${index}`, correlationId: crypto.randomUUID() });
    const normalized = normalizeManualMeasurement(input.measurement);
    return {
      id: `m-${String(index).padStart(3, "0")}`, marker: input.measurement.marker, capturedAt: input.capturedAt, submittedAt: input.capturedAt,
      normalizedPayload: normalized.normalizedPayload, originalPayload: input.measurement as Record<string, unknown>, normalizedUnit: normalized.normalizedUnit,
      method: input.method, deviceModel: input.deviceModel, sourceTimeZone: input.sourceTimeZone, reviewEligible: true, superseded: false,
    };
  });
}

describe("measurement form to ranked score", () => {
  it("produces an eligible six-marker score with consistency-weighted sleep, ignoring body weight", () => {
    const rules = { ...draftRules, evidencePolicy: { ...draftRules.evidencePolicy, sleepMode: "combined" as const } };
    const config: ScoringConfig = { version: "form-test", state: "frozen", approvalsComplete: false, ...rules };
    const measurements = toCalculationMeasurements([...windowEntries("2027-01-01", false), ...windowEntries("2027-03-18", true)]);
    const { trace } = calculateParticipant({
      participantId: "p1", config, referenceVersion: "synthetic-ref-v1",
      profile: { profileVersion: "1", ageBand: "30-39", referenceCategory: "Female", verifiedHeightCm: "168", heightVersion: "1", referenceVersion: "synthetic-ref-v1" },
      evidencePolicy: rules.evidencePolicy, healthyBands: rules.healthyBands, measurements,
      baselineWindow: { start: "2027-01-01T00:00:00Z", endExclusive: "2027-01-15T00:00:00Z" },
      currentWindow: { start: "2027-03-18T00:00:00Z", endExclusive: "2027-04-01T00:00:00Z" },
    });
    expect(trace.reasons).toEqual([]);
    expect(trace.status).toBe("eligible");
    expect(Object.keys(trace.markers).sort()).toEqual(["blood_pressure", "body_fat", "hba1c", "sleep", "vo2", "waist_height"]);
    expect(Number(trace.improvementScore)).toBeGreaterThan(0);
    expect(measurements.filter((reading) => reading.marker === "body_weight")).toHaveLength(2);
  });
});
