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
