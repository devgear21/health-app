import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

export function canonical(value: Decimal): string {
  return value.toDecimalPlaces(12).toString();
}

export function clampScore(value: Decimal): Decimal {
  return Decimal.max(0, Decimal.min(100, value));
}

/** Points on the straight line from the zero goalpost (0) to the full-score goalpost (100), capped at both ends, whichever direction is healthier. */
export function goalpostScore(value: Decimal.Value, full: Decimal.Value, zero: Decimal.Value): Decimal {
  const z = new Decimal(zero);
  return clampScore(new Decimal(value).minus(z).div(new Decimal(full).minus(z)).times(100));
}
