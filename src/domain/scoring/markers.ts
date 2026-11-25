import { canonical, Decimal, goalpostScore } from "./decimal";

export type ScoreResult =
  | { status: "eligible"; score: string; flags: string[] }
  | { status: "withheld"; score: null; reasons: string[] };

/** Every marker score comes off a goalpost line, which already caps it at 0-100. */
function eligible(score: Decimal, flags: string[] = []): ScoreResult {
  return { status: "eligible", score: canonical(score), flags };
}

function withheld(reason: string): ScoreResult {
  return { status: "withheld", score: null, reasons: [reason] };
}

export function scoreVo2(value: string, target: string): ScoreResult {
  const v = new Decimal(value);
  const t = new Decimal(target);
  if (v.lt(0)) throw new RangeError("VO2 value must be non-negative");
  if (t.lte(0)) throw new RangeError("VO2 target must be positive");
  return eligible(goalpostScore(v, t, 0));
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
  return eligible(goalpostScore(ratio, "0.49", "0.7"));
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
  return eligible(goalpostScore(value, "5.6", "7.6"));
}

export function scoreRestingHeartRate(bpm: string): ScoreResult {
  const value = new Decimal(bpm);
  if (value.lte(0)) throw new RangeError("resting heart rate must be positive");
  return eligible(goalpostScore(value, 60, 100));
}

export type BodyFatGoalposts = { floor: string; full: string; zero: string };

export function scoreBodyFat(percent: string, goalposts: BodyFatGoalposts): ScoreResult {
  const value = new Decimal(percent);
  const floor = new Decimal(goalposts.floor);
  const full = new Decimal(goalposts.full);
  const zero = new Decimal(goalposts.zero);
  if (floor.lt(0) || !floor.lt(full) || !full.lt(zero)) throw new RangeError("body-fat goalposts must satisfy 0 <= floor < full < zero");
  if (value.lt(floor)) return withheld("body_fat_below_review_floor");
  return eligible(goalpostScore(value, full, zero));
}
