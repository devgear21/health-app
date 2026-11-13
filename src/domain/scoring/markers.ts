import { canonical, clampScore, Decimal } from "./decimal";

export type ScoreResult =
  | { status: "eligible"; score: string; flags: string[] }
  | { status: "withheld"; score: null; reasons: string[] };

type Anchor = readonly [Decimal.Value, Decimal.Value];

function eligible(score: Decimal.Value, flags: string[] = []): ScoreResult {
  return { status: "eligible", score: canonical(clampScore(new Decimal(score))), flags };
}

function withheld(reason: string): ScoreResult {
  return { status: "withheld", score: null, reasons: [reason] };
}

function interpolate(x: Decimal, anchors: readonly Anchor[]): Decimal {
  for (let i = 1; i < anchors.length; i += 1) {
    const [leftX, leftY] = anchors[i - 1]!.map((v) => new Decimal(v)) as [Decimal, Decimal];
    const [rightX, rightY] = anchors[i]!.map((v) => new Decimal(v)) as [Decimal, Decimal];
    if (x.lte(rightX)) return leftY.plus(x.minus(leftX).div(rightX.minus(leftX)).times(rightY.minus(leftY)));
  }
  return new Decimal(anchors.at(-1)![1]);
}

export function scoreVo2(value: string, target: string): ScoreResult {
  const v = new Decimal(value);
  const t = new Decimal(target);
  if (v.lt(0)) throw new RangeError("VO2 value must be non-negative");
  if (t.lte(0)) throw new RangeError("VO2 target must be positive");
  return eligible(v.div(t).times(100));
}

// FRIEND treadmill equation: VO₂ max = speed (m/min) × (0.17 + fractional grade × 0.79) + 3.5.
export function vo2FromFriendTreadmill(speed: string, speedUnit: "km/h" | "mph", gradePercent: string): string {
  const raw = new Decimal(speed);
  const grade = new Decimal(gradePercent);
  if (!raw.isFinite() || raw.lte(0)) throw new RangeError("treadmill speed must be positive");
  if (!grade.isFinite() || grade.lt(0)) throw new RangeError("treadmill grade cannot be negative");
  const metresPerMinute = raw.times(speedUnit === "mph" ? "1609.344" : "1000").div(60);
  return canonical(metresPerMinute.times(new Decimal("0.17").plus(grade.div(100).times("0.79"))).plus("3.5"));
}

export function scoreWaistHeight(waistCm: string, heightCm: string): ScoreResult {
  const waist = new Decimal(waistCm);
  const height = new Decimal(heightCm);
  if (waist.lte(0) || height.lte(0)) throw new RangeError("waist and height must be positive");
  const ratio = waist.div(height);
  if (ratio.lt("0.4")) return withheld("waist_ratio_below_review_floor");
  if (ratio.lte("0.49")) return eligible(100);
  if (ratio.gte("0.7")) return eligible(0);
  return eligible(interpolate(ratio, [["0.49", 100], ["0.6", 50], ["0.7", 0]]));
}

export function convertHba1cMmolMolToPercent(value: string): string {
  const mmolMol = new Decimal(value);
  if (mmolMol.lt(0)) throw new RangeError("HbA1c must be non-negative");
  return canonical(mmolMol.times("0.09148").plus("2.152"));
}

export function scoreHba1c(percent: string, context: { withinLabRange: boolean; knownDiabetes?: boolean; pregnant?: boolean; reliable?: boolean }): ScoreResult {
  const value = new Decimal(percent);
  if (value.lt(0)) throw new RangeError("HbA1c must be non-negative");
  if (!context.withinLabRange) return withheld("hba1c_outside_lab_range");
  if (context.knownDiabetes) return withheld("hba1c_known_diabetes");
  if (context.pregnant) return withheld("hba1c_pregnancy");
  if (context.reliable !== true) return withheld("hba1c_reliability_uncertain");
  if (value.gte("6.5")) return withheld("hba1c_interpretation_needed");
  if (value.lte("5.6")) return eligible(100);
  return eligible(new Decimal(100).minus(value.minus("5.6").times(50)));
}

export function scoreBloodPressure(systolic: string, diastolic: string): ScoreResult {
  const sys = new Decimal(systolic);
  const dia = new Decimal(diastolic);
  if (sys.lte(0) || dia.lte(0)) throw new RangeError("blood-pressure components must be positive");
  if (sys.lt(90) || dia.lt(60)) return withheld("blood_pressure_low_context_required");
  const sysScore = sys.lte(120) ? new Decimal(100) : sys.gte(160) ? new Decimal(0) : interpolate(sys, [[120, 100], [130, 75], [140, 50], [160, 0]]);
  const diaScore = dia.lte(80) ? new Decimal(100) : dia.gte(100) ? new Decimal(0) : interpolate(dia, [[80, 100], [90, 50], [100, 0]]);
  return eligible(Decimal.min(sysScore, diaScore));
}

export function scoreBodyFat(percent: string, anchors: { lower: string; upper: string; outer: string }): ScoreResult {
  const value = new Decimal(percent);
  const lower = new Decimal(anchors.lower);
  const upper = new Decimal(anchors.upper);
  const outer = new Decimal(anchors.outer);
  if (lower.lt(0) || !lower.lt(upper) || !upper.lt(outer)) throw new RangeError("body-fat anchors must satisfy 0 <= lower < upper < outer");
  if (value.lt(lower)) return withheld("body_fat_below_review_floor");
  if (value.lte(upper)) return eligible(100);
  if (value.gte(outer.plus(10))) return eligible(0);
  return eligible(interpolate(value, [[upper, 100], [outer, 50], [outer.plus(10), 0]]));
}
