/**
 * The resting heart rate a wearable submits (spec "Resting heart rate"): the mean of the per-night values over the last
 * 30 nights, once at least 20 of them exist. Pure.
 */
import { addDays } from "@/domain/dates";
import { Decimal } from "@/domain/scoring/decimal";

export const RHR_WINDOW_NIGHTS = 30;
export const RHR_MIN_NIGHTS = 20;

export type RhrNight = { localDate: string; value: string };

/**
 * The window is the 30 nights dated before `today` (each night is dated by its local wake date). Leaving today's night
 * out means the average never depends on the hour the daily run happens; last night counts from tomorrow.
 * Returns the mean rounded half up to one decimal place, or null when fewer than 20 of those nights exist.
 */
export function restingHeartRateAverage(nights: readonly RhrNight[], today: string): string | null {
  const first = addDays(today, -RHR_WINDOW_NIGHTS);
  const inWindow = nights.filter((night) => night.localDate >= first && night.localDate < today);
  if (inWindow.length < RHR_MIN_NIGHTS) return null;
  const sum = inWindow.reduce((total, night) => total.plus(night.value), new Decimal(0));
  return sum.div(inWindow.length).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toString();
}
