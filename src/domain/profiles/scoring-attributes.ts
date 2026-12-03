import { calendarDateParts } from "@/domain/dates";

import type { ConsentDecision, ConsentPurpose } from "./consent";

function parts(value: string): [number, number, number] {
  const date = calendarDateParts(value);
  if (!date) throw new RangeError("date must be a real YYYY-MM-DD calendar date");
  return date;
}

// Decade bands match the reference tables ("30-39"). Ages the tables do not cover still get a band, so they resolve as outside scope rather than being clamped.
export function ageBandOn(dateOfBirth: string, on: string): string {
  const [birthYear, birthMonth, birthDay] = parts(dateOfBirth);
  const [year, month, day] = parts(on);
  let age = year - birthYear;
  if (month < birthMonth || (month === birthMonth && day < birthDay)) age -= 1;
  if (age < 0) throw new RangeError("date of birth is after the reference date");
  const start = Math.floor(age / 10) * 10;
  return `${start}-${start + 9}`;
}

/** The age bands the reference tables cover: the only ones a participant or admin can declare. */
export const DECLARABLE_AGE_BANDS = ["20-29", "30-39", "40-49", "50-59", "60-69", "70-79"] as const;

/**
 * The age band for a declaration made on `on`. Unlike `ageBandOn`, it refuses (with a RangeError) a date of birth whose
 * band no reference table covers, so a mistyped or placeholder date is caught when entered rather than leaving the
 * participant silently unscored.
 */
export function declarableAgeBandOn(dateOfBirth: string, on: string): (typeof DECLARABLE_AGE_BANDS)[number] {
  const band = ageBandOn(dateOfBirth, on);
  const declarable = DECLARABLE_AGE_BANDS.find((candidate) => candidate === band);
  if (!declarable) throw new RangeError(`age band ${band} is outside the reference tables`);
  return declarable;
}

// A participant may always make their first declaration; once a season is active, changes go through a correction request instead.
export function canSelfDeclareScoringProfile(input: { hasProfile: boolean; seasonActive: boolean }): boolean {
  return !input.hasProfile || !input.seasonActive;
}

export type OnboardingStep = "consent" | "scoring_profile" | "complete";

// Tests seed a finished participant with tests/helpers/onboarded-participant.ts; change it with this rule.
export function onboardingStep(input: { decisions: Partial<Record<ConsentPurpose, ConsentDecision>>; hasScoringProfile: boolean }): OnboardingStep {
  if (input.decisions.participation !== "acknowledged" || input.decisions.health_data_processing !== "granted") return "consent";
  return input.hasScoringProfile ? "complete" : "scoring_profile";
}
