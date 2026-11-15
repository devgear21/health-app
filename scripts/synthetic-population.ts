// Deterministic synthetic population, shared by the Simulation run tests and the local synthetic seed.
// Pure data: no database or service imports, so it can also drive engine-only checks.

export type Window = { startsOn: string; endsOn: string };
export type SeasonWindows = { baseline: Window; endpoint: Window };
export const SEASON = {
  startsOn: "2027-01-01",
  endsOn: "2027-03-31",
  baseline: { startsOn: "2027-01-01", endsOn: "2027-01-14" } satisfies Window,
  endpoint: { startsOn: "2027-03-18", endsOn: "2027-03-31" } satisfies Window,
  cutoffAt: "2027-04-01T00:00:00Z",
};

export type Scenario =
  | "random"
  | "golden" // hand-computed oracle: only VO2 improves, 80 -> 100
  | "maintainer" // inside every healthy band at baseline and endpoint
  | "high_baseline_only" // inside the bands at baseline, outside at endpoint
  | "tie" // identical evidence to the other tie participant
  | "late_joiner" // scoring profile only recorded after the baseline window opened
  | "no_profile" // context the profile form cannot record (e.g. age 80+), so no profile
  | "correction" // a wrong VO2 reading corrected mid-season
  | "disputed" // a disputed but reviewed-eligible reading
  | "missing_endpoint" // no endpoint sleep evidence
  | "shift_worker" // sleep flagged as shift work
  | "consent_withdrawn" // health-data consent withdrawn after all evidence was submitted
  | "rejected_evidence"; // reviewer rejects the baseline HbA1c

export type MarkerValues = { vo2: number; waistCm: number; hba1c: number; systolic: number; diastolic: number; bodyFat: number; sleepHours: number };

export type Persona = {
  key: string;
  scenario: Scenario;
  ageBand: "20-29" | "30-39" | "40-49" | "50-59" | "60-69" | "70-79";
  category: "Male" | "Female";
  heightCm: number;
  baseline: MarkerValues;
  endpoint: MarkerValues;
};

export type ReadingSpec = {
  window: "baseline" | "endpoint";
  measurement: Record<string, unknown> & { marker: string };
  capturedAt: string;
  method: string;
  deviceModel?: string;
  tag?: "wrong_vo2" | "disputed" | "rejected";
};

// mulberry32: small, fast, reproducible.
export function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const between = (next: () => number, low: number, high: number) => round1(low + next() * (high - low));

// Values that score 100 on every marker for a 30-39 Male, height 180 cm.
const HEALTHY: MarkerValues = { vo2: 50, waistCm: 85, hba1c: 5.2, systolic: 115, diastolic: 75, bodyFat: 15, sleepHours: 7.5 };
// Values that score clearly below the 80-point healthy bands.
const UNHEALTHY: MarkerValues = { vo2: 33, waistCm: 102, hba1c: 6.2, systolic: 138, diastolic: 88, bodyFat: 24, sleepHours: 5.5 };

function fixed(key: string, scenario: Scenario, baseline: MarkerValues, endpoint: MarkerValues): Persona {
  return { key, scenario, ageBand: "30-39", category: "Male", heightCm: 180, baseline, endpoint };
}

export function randomPersona(key: string, next: () => number): Persona {
  const category = next() < 0.5 ? "Male" : "Female";
  const ageBand = (["20-29", "30-39", "40-49", "50-59", "60-69"] as const)[Math.floor(next() * 5)]!;
  const heightCm = category === "Male" ? between(next, 168, 192) : between(next, 155, 178);
  const baseline: MarkerValues = {
    vo2: between(next, 28, 52),
    waistCm: round1(heightCm * (0.44 + next() * 0.16)),
    hba1c: between(next, 4.9, 6.3),
    systolic: between(next, 108, 145),
    diastolic: between(next, 68, 92),
    bodyFat: category === "Male" ? between(next, 12, 27) : between(next, 24, 39),
    sleepHours: between(next, 5.2, 8.4),
  };
  // Mostly improvement, with some deterioration.
  const trend = next() * 1.3 - 0.3;
  const endpoint: MarkerValues = {
    vo2: round1(baseline.vo2 * (1 + 0.12 * trend)),
    waistCm: round1(baseline.waistCm * (1 - 0.05 * trend)),
    hba1c: round1(baseline.hba1c - 0.3 * trend),
    systolic: round1(baseline.systolic - 8 * trend),
    diastolic: round1(baseline.diastolic - 5 * trend),
    bodyFat: round1(baseline.bodyFat * (1 - 0.08 * trend)),
    sleepHours: round1(Math.min(8.5, baseline.sleepHours + 0.6 * trend)),
  };
  return { key, scenario: "random", ageBand, category, heightCm, baseline, endpoint };
}

export function buildPopulation(seed: number, randomCount = 18): Persona[] {
  const next = rng(seed);
  const tieValues: MarkerValues = { vo2: 41.2, waistCm: 92, hba1c: 5.7, systolic: 124, diastolic: 79, bodyFat: 19, sleepHours: 6.8 };
  const tieEndpoint: MarkerValues = { ...tieValues, vo2: 44.1, systolic: 119 };
  return [
    // 38.64 / 48.3 = exactly 80% of the 30-39 Male VO2 target.
    fixed("golden", "golden", { ...HEALTHY, vo2: 38.64 }, { ...HEALTHY, vo2: 48.3 }),
    fixed("maintainer", "maintainer", HEALTHY, HEALTHY),
    fixed("high-baseline-only", "high_baseline_only", HEALTHY, UNHEALTHY),
    fixed("tie-a", "tie", tieValues, tieEndpoint),
    fixed("tie-b", "tie", tieValues, tieEndpoint),
    fixed("late-joiner", "late_joiner", UNHEALTHY, HEALTHY),
    fixed("no-profile", "no_profile", UNHEALTHY, HEALTHY),
    fixed("correction", "correction", UNHEALTHY, HEALTHY),
    fixed("disputed", "disputed", UNHEALTHY, HEALTHY),
    fixed("missing-endpoint", "missing_endpoint", UNHEALTHY, HEALTHY),
    fixed("shift-worker", "shift_worker", HEALTHY, HEALTHY),
    fixed("consent-withdrawn", "consent_withdrawn", UNHEALTHY, HEALTHY),
    fixed("rejected-evidence", "rejected_evidence", UNHEALTHY, HEALTHY),
    ...Array.from({ length: randomCount }, (_, index) => randomPersona(`random-${String(index + 1).padStart(2, "0")}`, next)),
  ];
}

const day = (date: string, offset: number) => new Date(Date.parse(`${date}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const at = (date: string, offset: number, time: string) => `${day(date, offset)}T${time}Z`;
const fmt = (value: number) => String(value);

export function readingsFor(persona: Persona, season: SeasonWindows = SEASON): ReadingSpec[] {
  const specs: ReadingSpec[] = [];
  for (const window of ["baseline", "endpoint"] as const) {
    const start = season[window].startsOn;
    const values = persona[window];
    for (const offset of [0, 2, 4]) {
      specs.push({ window, measurement: { marker: "vo2_max", value: fmt(values.vo2), unit: "ml/kg/min" }, capturedAt: at(start, offset, "07:00:00"), method: "submaximal treadmill test", deviceModel: "Synthetic Tracker" });
    }
    for (const offset of [0, 1]) {
      specs.push({ window, measurement: { marker: "waist_circumference", value: fmt(values.waistCm), unit: "cm" }, capturedAt: at(start, offset, "07:30:00"), method: "tape at navel" });
    }
    specs.push({ window, measurement: { marker: "hba1c", value: fmt(values.hba1c), unit: "%", labContext: { withinLabRange: true, reliable: true } }, capturedAt: at(start, 1, "09:00:00"), method: "lab venous", ...(window === "baseline" && persona.scenario === "rejected_evidence" ? { tag: "rejected" as const } : {}) });
    for (let offset = 0; offset < 4; offset += 1) {
      for (const time of ["08:00:00", "08:05:00"]) {
        specs.push({ window, measurement: { marker: "blood_pressure", systolic: fmt(values.systolic), diastolic: fmt(values.diastolic), unit: "mmHg" }, capturedAt: at(start, offset, time), method: "upper-arm cuff", deviceModel: "Synthetic Cuff" });
      }
    }
    for (const offset of [0, 1, 2]) {
      specs.push({ window, measurement: { marker: "body_fat", value: fmt(values.bodyFat), unit: "%", conditionKey: "morning-fasted" }, capturedAt: at(start, offset, "06:45:00"), method: "bioimpedance scale", deviceModel: "Synthetic Scale" });
    }
    if (!(window === "endpoint" && persona.scenario === "missing_endpoint")) {
      for (let offset = 0; offset < 10; offset += 1) {
        specs.push({ window, measurement: { marker: "sleep", duration: fmt(values.sleepHours), unit: "hours", sleepDate: day(start, offset), onsetMinute: 1380 + (offset % 3) * 5, wakeMinute: 420 + (offset % 2) * 10, timezoneOffsetMinutes: 0, ...(persona.scenario === "shift_worker" ? { shiftWork: true } : {}) }, capturedAt: at(start, offset, "07:15:00"), method: "wearable sleep tracker", deviceModel: "Synthetic Band" });
      }
    }
  }
  if (persona.scenario === "correction") {
    // An extra baseline VO2 reading typed wrongly (outlier) that the participant later corrects.
    specs.push({ window: "baseline", measurement: { marker: "vo2_max", value: "88.0", unit: "ml/kg/min" }, capturedAt: at(season.baseline.startsOn, 6, "07:00:00"), method: "submaximal treadmill test", deviceModel: "Synthetic Tracker", tag: "wrong_vo2" });
  }
  if (persona.scenario === "disputed") specs[0] = { ...specs[0]!, tag: "disputed" };
  return specs;
}
