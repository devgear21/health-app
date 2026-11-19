/** How many readings a marker needs and how many days back its scoring window reaches. */
export type WindowRule = { windowDays: number; minimumReadings: number };

/**
 * Each marker's evidence rule, part of the scoring configuration and frozen with it.
 * VO₂ max has a window for single tests (laboratory, treadmill) and one for wearable estimates.
 * Resting heart rate's minimum is the manual-pulse mornings; a wearable 30-day average counts alone.
 * Device and method matching and score holds are not configurable.
 */
export type EvidenceRules = {
  vo2: { singleTest: WindowRule; wearable: WindowRule };
  waist_height: WindowRule & { maximumSpreadCm: string };
  hba1c: WindowRule;
  resting_heart_rate: WindowRule;
  body_fat: WindowRule;
  sleep: WindowRule;
};

export const minimumWindowDays = 7;
export const maximumWindowDays = 180;

export function defaultEvidenceRules(): EvidenceRules {
  return {
    vo2: { singleTest: { windowDays: 90, minimumReadings: 1 }, wearable: { windowDays: 14, minimumReadings: 3 } },
    waist_height: { windowDays: 14, minimumReadings: 2, maximumSpreadCm: "1" },
    hba1c: { windowDays: 90, minimumReadings: 1 },
    resting_heart_rate: { windowDays: 14, minimumReadings: 3 },
    body_fat: { windowDays: 14, minimumReadings: 3 },
    sleep: { windowDays: 14, minimumReadings: 10 },
  };
}

