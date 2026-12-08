/**
 * The resting heart rate a wearable submits (spec "Resting heart rate"): the mean of the per-night values over the last
 * 30 nights, once at least 20 of them exist. Pure.
 */
import { addDays } from "@/domain/dates";

export const RHR_WINDOW_NIGHTS = 30;
export const RHR_MIN_NIGHTS = 20;

export type RhrNight = { localDate: string; value: string };

/**
 * The window is the 30 nights dated before `today` (each night is dated by its local wake date), so a run early in the
 * day never counts a night that has not ended. Returns null when fewer than 20 of those nights exist.
 */
export function restingHeartRateAverage(nights: readonly RhrNight[], today: string): string | null {
  const first = addDays(today, -RHR_WINDOW_NIGHTS);
  const inWindow = nights.filter((night) => night.localDate >= first && night.localDate < today);
  if (inWindow.length < RHR_MIN_NIGHTS) return null;
  const sum = inWindow.reduce((total, night) => total + Number(night.value), 0);
  // Tenths from the sum, not the mean, so 1001 / 20 = 50.05 rounds to 50.1 rather than losing the half to float error.
  return String(Math.round((sum * 10) / inWindow.length) / 10);
}
