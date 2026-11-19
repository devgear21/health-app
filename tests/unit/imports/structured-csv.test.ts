import { describe, expect, it } from "vitest";

import { structuredImportColumns } from "@/contracts/imports";
import { parseStructuredMeasurementCsv, StructuredImportError } from "@/domain/imports/structured-csv";

const participantId = "10000000-0000-4000-8000-000000000001";
const header = structuredImportColumns.join(",");

describe("structured measurement CSV v1", () => {
  it("parses quoted fields and all marker-specific shapes without changing scoring policy", () => {
    const csv = [
      header,
      `health-measurements-v2,${participantId},evt-1,2026-01-10T08:00:00+05:00,Asia/Karachi,vo2_max,42.5,ml/kg/min,"Lab, supervised",Device A`,
      `health-measurements-v2,${participantId},evt-2,2026-01-11T08:00:00+05:00,Asia/Karachi,resting_heart_rate,58,bpm,Wearable 30-day average,Device B`,
      `health-measurements-v2,${participantId},evt-3,2026-01-12T08:00:00+05:00,Asia/Karachi,sleep,435,minutes,wearable,Device C`,
    ].join("\n");

    const result = parseStructuredMeasurementCsv(csv);
    expect(result.failures).toEqual([]);
    expect(result.rows).toHaveLength(3);
    expect(result.rows[0].input.measurement).toEqual({ marker: "vo2_max", value: "42.5", unit: "ml/kg/min" });
    expect(result.rows[0].input.method).toBe("Lab, supervised");
    expect(result.rows[1].input.measurement).toEqual({ marker: "resting_heart_rate", value: "58", unit: "bpm" });
    expect(result.rows[2].input.measurement).toEqual({ marker: "sleep", duration: "435", unit: "minutes" });
    expect(result.fileHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("isolates malformed rows and reports only bounded operational codes", () => {
    const csv = [
      header,
      `health-measurements-v2,${participantId},good,2026-01-10T08:00:00Z,Etc/UTC,body_fat,19.2,%25,scan,Device A`,
      `health-measurements-v2,not-a-uuid,bad,2026-01-10T08:00:00Z,Etc/UTC,vo2_max,42,ml/kg/min,test,Device A`,
      `health-measurements-v2,${participantId},bad-bp,2026-01-10T08:00:00Z,Etc/UTC,blood_pressure,120,mmHg,cuff,Device B`,
      `health-measurements-v2,${participantId},bad-rhr,2026-01-10T08:00:00Z,Etc/UTC,resting_heart_rate,72,mmHg,watch,Device B`,
      `health-measurements-v2,${participantId},rhr-unknown-method,2026-01-10T08:00:00Z,Etc/UTC,resting_heart_rate,72,bpm,Garmin RHR,Device B`,
      "too,few,columns",
    ].join("\n").replace("%25", "%");

    const result = parseStructuredMeasurementCsv(csv);
    expect(result.rows.map((row) => row.sourceEventId)).toEqual(["good"]);
    expect(result.failures).toEqual([
      { line: 3, code: "invalid_row" },
      { line: 4, code: "invalid_row" },
      { line: 5, code: "invalid_measurement" },
      { line: 6, code: "invalid_measurement" },
      { line: 7, code: "column_count" },
    ]);
  });

  it("rejects schema drift, unclosed quotes and oversized batches at the file boundary", () => {
    expect(() => parseStructuredMeasurementCsv("wrong,header\n1,2")).toThrowError(expect.objectContaining({ code: "invalid_header" }));
    expect(() => parseStructuredMeasurementCsv(`${header}\n"unclosed`)).toThrowError(expect.objectContaining({ code: "invalid_csv" }));
    expect(() => parseStructuredMeasurementCsv(`${header}\n${header}\n${header}`, 1)).toThrowError(expect.objectContaining({ code: "too_many_rows" }));
    expect(new StructuredImportError("empty_file").message).toBe("empty_file");
  });
});
