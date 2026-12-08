import { z } from "zod";

import { calendarDate } from "@/contracts/calendar-date";

const decimal = z.string().regex(/^\d+(?:\.\d+)?$/);
export const measurement = z.discriminatedUnion("marker", [
  z.object({ marker: z.literal("vo2_max"), value: decimal.optional(), treadmill: z.object({ speed: decimal, speedUnit: z.enum(["km/h", "mph"]), gradePercent: decimal }).optional(), unit: z.literal("ml/kg/min") }),
  z.object({ marker: z.literal("waist_circumference"), value: decimal, unit: z.enum(["cm", "in"]) }),
  z.object({ marker: z.literal("hba1c"), value: decimal, unit: z.enum(["%", "mmol/mol"]), labContext: z.object({ withinLabRange: z.boolean(), reliable: z.boolean(), knownDiabetes: z.boolean().optional(), pregnant: z.boolean().optional() }).optional() }),
  z.object({ marker: z.literal("resting_heart_rate"), value: decimal, unit: z.literal("bpm") }),
  z.object({ marker: z.literal("body_fat"), value: decimal, unit: z.literal("%"), conditionKey: z.string().trim().min(1).max(100).optional() }),
  z.object({ marker: z.literal("body_weight"), value: decimal, unit: z.enum(["kg", "lb"]) }),
  z.object({ marker: z.literal("sleep"), duration: decimal, unit: z.enum(["minutes", "hours"]), sleepDate: calendarDate.optional(), onsetMinute: z.number().int().min(0).max(1439).optional(), wakeMinute: z.number().int().min(0).max(1439).optional(), timezoneOffsetMinutes: z.number().int().min(-840).max(840).optional(), shiftWork: z.boolean().optional() }),
]);

const timeZone = z.string().trim().min(1).max(100).refine((value) => {
  try { new Intl.DateTimeFormat("en", { timeZone: value }).format(); return true; } catch { return false; }
}, "Invalid IANA time zone");

export const submitMeasurementInput = z.object({
  measurement,
  capturedAt: z.string().datetime({ offset: true }),
  sourceTimeZone: timeZone,
  method: z.string().trim().min(1).max(100),
  deviceModel: z.string().trim().min(1).max(120).optional(),
  sourceEventId: z.string().trim().min(1).max(200),
  supersedesId: z.string().uuid().optional(),
  correlationId: z.string().uuid(),
});

export type MeasurementPayload = z.infer<typeof measurement>;
export type SubmitMeasurementInput = z.infer<typeof submitMeasurementInput>;
