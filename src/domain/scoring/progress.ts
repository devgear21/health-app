import { canonical, clampScore, Decimal } from "./decimal";

export function scoreProgress(baseline: string, current: string, mode: "protected" | "capped" | "original", gap: string): string {
  const b = clampScore(new Decimal(baseline));
  const c = clampScore(new Decimal(current));
  const configuredGap = new Decimal(gap);
  if (configuredGap.lte(0)) throw new RangeError("configured gap must be positive");
  if (mode === "original" && b.eq(100)) return "0";
  const denominator = mode === "protected"
    ? Decimal.max(new Decimal(100).minus(b), configuredGap)
    : mode === "capped" ? configuredGap : new Decimal(100).minus(b);
  return canonical(clampScore(c.minus(b).div(denominator).times(100)));
}

export function selectImprovement(progress: string, maintenanceEligible: boolean, maintenanceCredit: string): string {
  const p = clampScore(new Decimal(progress));
  const maintenance = maintenanceEligible ? clampScore(new Decimal(maintenanceCredit)) : new Decimal(0);
  return canonical(Decimal.max(p, maintenance));
}
