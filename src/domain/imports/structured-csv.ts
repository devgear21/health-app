import { createHash } from "node:crypto";

import { z } from "zod";

import { structuredImportColumns, structuredImportRow, type StructuredImportRow } from "@/contracts/imports";
import { submitMeasurementInput, type SubmitMeasurementInput } from "@/contracts/measurements";
import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";
import { acceptedMethods } from "@/domain/evidence/methods";

export type ImportRowFailure = {
  line: number;
  code: "column_count" | "invalid_row" | "invalid_measurement";
};

export type ParsedImportRow = {
  line: number;
  participantId: string;
  sourceEventId: string;
  input: Omit<SubmitMeasurementInput, "correlationId">;
};

export type StructuredImportResult = {
  schemaVersion: "health-measurements-v2";
  fileHash: string;
  rows: ParsedImportRow[];
  failures: ImportRowFailure[];
};

export class StructuredImportError extends Error {
  constructor(readonly code: "empty_file" | "invalid_csv" | "invalid_header" | "too_many_rows") {
    super(code);
    this.name = "StructuredImportError";
  }
}

function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  // After a closing quote only a delimiter or the end of the record may follow.
  let afterClosingQuote = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (quoted) {
      if (character === '"' && content[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        afterClosingQuote = true;
      } else {
        field += character;
      }
      continue;
    }
    if (afterClosingQuote && character !== "," && character !== "\n" &&
      !(character === "\r" && (index + 1 === content.length || content[index + 1] === "\n"))) {
      throw new StructuredImportError("invalid_csv");
    }
    if (character === '"') {
      if (field.length > 0) throw new StructuredImportError("invalid_csv");
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
      afterClosingQuote = false;
    } else if (character === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
      afterClosingQuote = false;
    } else {
      field += character;
    }
  }
  if (quoted) throw new StructuredImportError("invalid_csv");
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

function measurementFor(row: StructuredImportRow): z.input<typeof submitMeasurementInput>["measurement"] {
  switch (row.marker) {
    case "resting_heart_rate":
      return { marker: row.marker, value: row.value, unit: row.unit as "bpm" };
    case "waist_circumference":
      return { marker: row.marker, value: row.value, unit: row.unit as "cm" | "in" };
    case "sleep":
      return { marker: row.marker, duration: row.value, unit: row.unit as "minutes" | "hours" };
    case "vo2_max":
      return { marker: row.marker, value: row.value, unit: row.unit as "ml/kg/min" };
    case "hba1c":
      return { marker: row.marker, value: row.value, unit: row.unit as "%" | "mmol/mol" };
    case "body_fat":
      return { marker: row.marker, value: row.value, unit: row.unit as "%" };
    case "body_weight":
      return { marker: row.marker, value: row.value, unit: row.unit as "kg" | "lb" };
  }
}

// Normalisation owns the physiological bounds, so a row it would reject is invalid here too.
function passesNormalization(measurement: SubmitMeasurementInput["measurement"]): boolean {
  try {
    normalizeManualMeasurement(measurement);
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

export function parseStructuredMeasurementCsv(content: string, maximumRows = 5_000): StructuredImportResult {
  const normalizedContent = content.startsWith("\uFEFF") ? content.slice(1) : content;
  if (normalizedContent.trim().length === 0) throw new StructuredImportError("empty_file");
  const parsed = parseCsv(normalizedContent);
  const header = parsed.shift();
  if (!header || header.length !== structuredImportColumns.length ||
    header.some((column, index) => column !== structuredImportColumns[index])) {
    throw new StructuredImportError("invalid_header");
  }
  if (parsed.length > maximumRows) throw new StructuredImportError("too_many_rows");

  const rows: ParsedImportRow[] = [];
  const failures: ImportRowFailure[] = [];
  parsed.forEach((values, index) => {
    const line = index + 2;
    if (values.length !== structuredImportColumns.length) {
      failures.push({ line, code: "column_count" });
      return;
    }
    const raw = Object.fromEntries(structuredImportColumns.map((column, columnIndex) => [column, values[columnIndex]]));
    const rowResult = structuredImportRow.safeParse(raw);
    if (!rowResult.success) {
      failures.push({ line, code: "invalid_row" });
      return;
    }
    const row = rowResult.data;
    const inputResult = submitMeasurementInput.omit({ correlationId: true }).safeParse({
      measurement: measurementFor(row),
      capturedAt: row.captured_at,
      sourceTimeZone: row.source_time_zone,
      method: row.method,
      deviceModel: row.device_model || undefined,
      sourceEventId: row.source_event_id,
    });
    // Resting heart rate scoring depends on the method name (a wearable 30-day figure counts alone), so free text is not allowed.
    const unknownRestingHeartRateMethod = row.marker === "resting_heart_rate" && !(acceptedMethods.resting_heart_rate as readonly string[]).includes(row.method);
    if (!inputResult.success || unknownRestingHeartRateMethod || !passesNormalization(inputResult.data.measurement)) {
      failures.push({ line, code: "invalid_measurement" });
      return;
    }
    rows.push({
      line,
      participantId: row.participant_id,
      sourceEventId: row.source_event_id,
      input: inputResult.data,
    });
  });

  return {
    schemaVersion: "health-measurements-v2",
    fileHash: createHash("sha256").update(normalizedContent).digest("hex"),
    rows,
    failures,
  };
}
