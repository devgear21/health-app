export type SleepMode = "duration-only" | "combined";

import { canonical, clampScore, Decimal } from "./decimal";

const anchors: ReadonlyArray<readonly [Decimal.Value, Decimal.Value]> = [
  [4, 0], [5, 40], [6, 70], [7, 100], [9, 100], [10, 40], [12, 0],
];

export function scoreSleepDuration(hours: number): string {
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) throw new RangeError("sleep duration must be between 0 and 24 hours");
  const x = new Decimal(hours);
  if (x.lte(4) || x.gte(12)) return "0";
  for (let i = 1; i < anchors.length; i += 1) {
    const [x1, y1] = anchors[i - 1]!.map((v) => new Decimal(v)) as [Decimal, Decimal];
    const [x2, y2] = anchors[i]!.map((v) => new Decimal(v)) as [Decimal, Decimal];
    if (x.lte(x2)) return canonical(y1.plus(x.minus(x1).div(x2.minus(x1)).times(y2.minus(y1))));
  }
  return "0";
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
