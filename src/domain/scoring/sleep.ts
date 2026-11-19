export type SleepMode = "duration-only" | "combined";

import { canonical, clampScore, Decimal, goalpostScore } from "./decimal";


/** Too little and too much sleep both lose points: 7h/4h goalposts on the short side, 9h/12h on the long side. */
export function scoreSleepDuration(hours: number): string {
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) throw new RangeError("sleep duration must be between 0 and 24 hours");
  return canonical(hours <= 9 ? goalpostScore(hours, 7, 4) : goalpostScore(hours, 9, 12));
}

export function scoreSleepConsistency(jMinutes: number): string {
  if (!Number.isFinite(jMinutes) || jMinutes < 0) throw new RangeError("sleep consistency J must be a non-negative number");
  return canonical(clampScore(new Decimal(120).minus(jMinutes).div(90).times(100)));
}

export function combineSleepScores(durationScore: string, consistencyScore: string): string {
  const duration = clampScore(new Decimal(durationScore));
  const consistency = clampScore(new Decimal(consistencyScore));
  return canonical(duration.times(new Decimal("0.8").plus(new Decimal("0.2").times(consistency).div(100))));
}
