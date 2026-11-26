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

  it("reports values that manual normalisation would reject as invalid_measurement while valid rows still import", () => {
    const row = (id: string, marker: string, value: string, unit: string, method: string) =>
      `health-measurements-v2,${participantId},${id},2026-01-10T08:00:00Z,Etc/UTC,${marker},${value},${unit},${method},Device A`;
    const csv = [
      header,
      row("zero-rhr", "resting_heart_rate", "0", "bpm", "Manual pulse on waking"),
      row("good", "sleep", "1440", "minutes", "wearable"),
      row("long-sleep", "sleep", "1500", "minutes", "wearable"),
      row("zero-weight", "body_weight", "0", "kg", "scale"),
    ].join("\n");

    const result = parseStructuredMeasurementCsv(csv);
    expect(result.rows.map((parsed) => parsed.sourceEventId)).toEqual(["good"]);
    expect(result.failures).toEqual([
      { line: 2, code: "invalid_measurement" },
      { line: 4, code: "invalid_measurement" },
      { line: 5, code: "invalid_measurement" },
    ]);
  });

  it("rejects schema drift, unclosed quotes and oversized batches at the file boundary", () => {
    expect(() => parseStructuredMeasurementCsv("wrong,header\n1,2")).toThrowError(expect.objectContaining({ code: "invalid_header" }));
    expect(() => parseStructuredMeasurementCsv(`${header}\n"unclosed`)).toThrowError(expect.objectContaining({ code: "invalid_csv" }));
    expect(() => parseStructuredMeasurementCsv(`${header}\n${header}\n${header}`, 1)).toThrowError(expect.objectContaining({ code: "too_many_rows" }));
    expect(new StructuredImportError("empty_file").message).toBe("empty_file");
  });

  const vo2Row = (method: string, device = "Device A", id = "evt-1") =>
    `health-measurements-v2,${participantId},${id},2026-01-10T08:00:00Z,Etc/UTC,vo2_max,42,ml/kg/min,${method},${device}`;

  const lineEndings = [["LF", "\n"], ["CRLF", "\r\n"]];

  it.each(lineEndings)("rejects text after a closing quote, including after an empty quoted field (%s)", (_name, eol) => {
    const rows = ['"Laboratory test"x', '"Laboratory test" ', '""x', '"Lab""test"x'].map((method) => vo2Row(method));
    rows.push(vo2Row("Lab", '"Device A"x'));
    for (const row of rows) {
      expect(() => parseStructuredMeasurementCsv([header, row, vo2Row("Lab", "Device A", "evt-2")].join(eol)))
        .toThrowError(expect.objectContaining({ code: "invalid_csv" }));
    }
  });

  it.each(lineEndings)("keeps escaped quotes and quoted last fields with %s line endings", (_name, eol) => {
    const csv = [header, vo2Row('"Lab ""gold"" test"', '"Device A"'), vo2Row('"Lab"', '"Device ""B"""', "evt-2")].join(eol) + eol;

    const result = parseStructuredMeasurementCsv(csv);
    expect(result.failures).toEqual([]);
    expect(result.rows.map((parsed) => [parsed.input.method, parsed.input.deviceModel])).toEqual([
      ['Lab "gold" test', "Device A"],
      ["Lab", 'Device "B"'],
    ]);
  });
});
