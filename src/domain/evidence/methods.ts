import { canonical, Decimal } from "@/domain/scoring/decimal";

// Fixed method names: comparability compares methods exactly, so free text would let a typo break a participant's baseline.
export const acceptedMethods = {
  vo2_max: ["Laboratory test", "Treadmill test (FRIEND)", "Wearable estimate"],
  waist_circumference: ["Tape measure (standard protocol)"],
  hba1c: ["Laboratory test", "Home finger-prick kit"],
  blood_pressure: ["Upper-arm cuff", "Wrist cuff", "Clinic reading"],
  body_fat: ["DEXA", "BIA / smart scale", "Skinfold calipers", "Other approved method"],
  sleep: ["Wearable", "Sleep diary"],
  body_weight: ["Scale"],
} as const;

// A single laboratory or treadmill test is enough; wearable estimates need several readings to smooth out noise.
export const vo2SingleTestMethods: readonly string[] = ["Laboratory test", "Treadmill test (FRIEND)"];

export const bodyFatConditions = [
  ["morning_fasted", "Morning, before eating or drinking"],
  ["other_time", "Another time of day"],
] as const;

export function sleepHoursBetween(onsetMinute: number, wakeMinute: number): string {
  if (onsetMinute === wakeMinute) throw new RangeError("bedtime and wake time must differ");
  const minutes = (wakeMinute - onsetMinute + 1440) % 1440;
  return canonical(new Decimal(minutes).div(60));
}
