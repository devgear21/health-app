import { describe, expect, it } from "vitest";

import { structuredImportColumns } from "@/contracts/imports";
import type { SubmitMeasurementInput } from "@/contracts/measurements";
import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";
import { parseStructuredMeasurementCsv } from "@/domain/imports/structured-csv";

const participantId = "10000000-0000-4000-8000-000000000001";

describe("structured import and manual intake parity", () => {
  it("produces identical transport metadata and normalized values for every supported marker", () => {
    const csv = [
      structuredImportColumns.join(","),
      `health-measurements-v2,${participantId},vo2-1,2026-03-20T08:00:00+05:00,Asia/Karachi,vo2_max,42.5,ml/kg/min,cpet,Lab A`,
      `health-measurements-v2,${participantId},waist-1,2026-03-20T08:00:00+05:00,Asia/Karachi,waist_circumference,34,in,tape,Tape A`,
      `health-measurements-v2,${participantId},a1c-1,2026-03-20T08:00:00+05:00,Asia/Karachi,hba1c,42,mmol/mol,lab,Lab A`,
      `health-measurements-v2,${participantId},rhr-1,2026-03-20T08:00:00+05:00,Asia/Karachi,resting_heart_rate,58,bpm,Wearable 30-day average,Watch A`,
      `health-measurements-v2,${participantId},fat-1,2026-03-20T08:00:00+05:00,Asia/Karachi,body_fat,19.2,%25,dexa,Scanner A`.replace("%25", "%"),
      `health-measurements-v2,${participantId},sleep-1,2026-03-20T08:00:00+05:00,Asia/Karachi,sleep,450,minutes,wearable,Watch A`,
    ].join("\n");
    const imported = parseStructuredMeasurementCsv(csv).rows;
    const manual: Array<Omit<SubmitMeasurementInput, "correlationId">> = [
      { measurement: { marker: "vo2_max", value: "42.5", unit: "ml/kg/min" }, capturedAt: "2026-03-20T08:00:00+05:00", sourceTimeZone: "Asia/Karachi", method: "cpet", deviceModel: "Lab A", sourceEventId: "vo2-1" },
      { measurement: { marker: "waist_circumference", value: "34", unit: "in" }, capturedAt: "2026-03-20T08:00:00+05:00", sourceTimeZone: "Asia/Karachi", method: "tape", deviceModel: "Tape A", sourceEventId: "waist-1" },
      { measurement: { marker: "hba1c", value: "42", unit: "mmol/mol" }, capturedAt: "2026-03-20T08:00:00+05:00", sourceTimeZone: "Asia/Karachi", method: "lab", deviceModel: "Lab A", sourceEventId: "a1c-1" },
      { measurement: { marker: "resting_heart_rate", value: "58", unit: "bpm" }, capturedAt: "2026-03-20T08:00:00+05:00", sourceTimeZone: "Asia/Karachi", method: "Wearable 30-day average", deviceModel: "Watch A", sourceEventId: "rhr-1" },
      { measurement: { marker: "body_fat", value: "19.2", unit: "%" }, capturedAt: "2026-03-20T08:00:00+05:00", sourceTimeZone: "Asia/Karachi", method: "dexa", deviceModel: "Scanner A", sourceEventId: "fat-1" },
      { measurement: { marker: "sleep", duration: "450", unit: "minutes" }, capturedAt: "2026-03-20T08:00:00+05:00", sourceTimeZone: "Asia/Karachi", method: "wearable", deviceModel: "Watch A", sourceEventId: "sleep-1" },
    ];

    expect(imported).toHaveLength(manual.length);
    imported.forEach((row, index) => {
      const manualRow = manual[index]!;
      expect(row.input).toEqual(manualRow);
      expect(normalizeManualMeasurement(row.input.measurement)).toEqual(normalizeManualMeasurement(manualRow.measurement));
    });
  });
});
