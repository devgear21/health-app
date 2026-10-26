import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

export function canonical(value: Decimal): string {
  return value.toDecimalPlaces(12).toString();
}

export function clampScore(value: Decimal): Decimal {
  return Decimal.max(0, Decimal.min(100, value));
}
