import { canonical, Decimal } from "@/domain/scoring/decimal";

// Fixed method names: comparability compares methods exactly, so free text would let a typo break a participant's baseline.
export const acceptedMethods = {
  vo2_max: ["Laboratory test", "Treadmill test (FRIEND)", "Wearable estimate"],
  waist_circumference: ["Tape measure (standard protocol)"],
  hba1c: ["Laboratory test", "Home finger-prick kit"],
  resting_heart_rate: ["Wearable 30-day average", "Manual pulse on waking"],
  body_fat: ["DEXA", "BIA / smart scale", "Skinfold calipers", "Other approved method"],
  sleep: ["Wearable", "Sleep diary"],
  body_weight: ["Scale"],
} as const;

// A single laboratory or treadmill test is enough; wearable estimates need several readings to smooth out noise.
export const vo2SingleTestMethods: readonly string[] = ["Laboratory test", "Treadmill test (FRIEND)"];

// A wearable's 30-day figure already smooths day-to-day noise; manual pulse checks need several mornings.
export const restingHeartRateSummaryMethods: readonly string[] = ["Wearable 30-day average"];

export const bodyFatConditions = [
  ["morning_fasted", "Morning, before eating or drinking"],
  ["other_time", "Another time of day"],
] as const;

export function sleepHoursBetween(onsetMinute: number, wakeMinute: number): string {
  if (onsetMinute === wakeMinute) throw new RangeError("bedtime and wake time must differ");
  const minutes = (wakeMinute - onsetMinute + 1440) % 1440;
  return canonical(new Decimal(minutes).div(60));
}
