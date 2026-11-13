import { z } from "zod";

export const structuredImportVersion = z.literal("health-measurements-v1");

export const structuredImportColumns = [
  "schema_version",
  "participant_id",
  "source_event_id",
  "captured_at",
  "source_time_zone",
  "marker",
  "value",
  "unit",
  "systolic",
  "diastolic",
  "method",
  "device_model",
] as const;

const timeZone = z.string().trim().min(1).max(100).refine((value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}, "Invalid IANA time zone");

export const structuredImportRow = z.object({
  schema_version: structuredImportVersion,
  participant_id: z.string().uuid(),
  source_event_id: z.string().trim().min(1).max(200),
  captured_at: z.string().datetime({ offset: true }),
  source_time_zone: timeZone,
  marker: z.enum(["vo2_max", "waist_circumference", "hba1c", "blood_pressure", "body_fat", "body_weight", "sleep"]),
  value: z.string().trim(),
  unit: z.string().trim(),
  systolic: z.string().trim(),
  diastolic: z.string().trim(),
  method: z.string().trim().min(1).max(100),
  device_model: z.string().trim().max(120),
});

export type StructuredImportRow = z.infer<typeof structuredImportRow>;
