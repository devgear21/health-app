// The local demo's dates and readings, dated relative to today so the demo season is live: its baseline window has
// closed and there are daily publications to compare against. Pure data, so the unit tests can check it with the engine.
import { readingsFor, type MarkerValues, type Persona, type ReadingSpec, type Window } from "./synthetic-population";

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** How many past days get a daily publication, so arrows ("this week") and graphs have something to show. */
export const PUBLISHED_DAYS = 9;

export type DemoSeason = { startsOn: string; endsOn: string; baseline: Window };

/** A 100-day season 85 days in: the baseline window was its first two weeks. */
export function demoSeason(today: string): DemoSeason {
  return {
    startsOn: addDays(today, -85), endsOn: addDays(today, 14),
    baseline: { startsOn: addDays(today, -85), endsOn: addDays(today, -72) },
  };
}

/** The next season, a draft that starts the day after the demo season ends; the tester's place on it awaits their reply. */
export function demoNextSeason(today: string): DemoSeason {
  const startsOn = addDays(demoSeason(today).endsOn, 1);
  return { startsOn, endsOn: addDays(startsOn, 99), baseline: { startsOn, endsOn: addDays(startsOn, 13) } };
}

/**
 * Friends in the demo, by participant number (1 is the tester): a few accepted friendships, including some the tester
 * is not part of, plus one open request to the tester and one from them, so the Friends page shows every state.
 */
export const demoFriends: { friendships: ReadonlyArray<readonly [number, number]>; openRequests: ReadonlyArray<{ from: number; to: number }> } = {
  friendships: [[1, 2], [1, 3], [1, 4], [2, 3], [6, 7]],
  openRequests: [{ from: 8, to: 1 }, { from: 1, to: 10 }],
};

/**
 * When the seed fires the daily update: once on each of the past `PUBLISHED_DAYS` days, after the 02:00 UK cutoff
 * (03:00 UTC is after it in summer and winter), and finally at `now`, which adds today's run once its cutoff has passed.
 */
export function dailyUpdateTimes(today: string, now: Date): Date[] {
  const past = Array.from({ length: PUBLISHED_DAYS }, (_, index) => new Date(`${addDays(today, index - PUBLISHED_DAYS)}T03:00:00Z`));
  return [...past.filter((time) => time <= now), now];
}

/** The tester's own account: steady improvement, logging every day. */
export const demoTester: Persona = {
  key: "tester", scenario: "random", ageBand: "30-39", category: "Male", heightCm: 180,
  baseline: { vo2: 38, waistCm: 95, hba1c: 5.8, restingHr: 70, bodyFat: 22, sleepHours: 6.4 },
  recent: { vo2: 42, waistCm: 91, hba1c: 5.5, restingHr: 66, bodyFat: 20, sleepHours: 7.2 },
};

/** A reading as the seed enters it: `submittedAt` is when the participant typed it in, shortly after taking it. */
export type DemoReading = ReadingSpec & { submittedAt: string };

/** How many days of continuous recent logging lead up to today: longer than every scoring window but the slow tests'. */
export const LOGGING_DAYS = 24;

const round1 = (value: number) => Math.round(value * 10) / 10;
const minutesLater = (instant: string, minutes: number) => new Date(Date.parse(instant) + minutes * 60_000).toISOString();

/**
 * A participant's demo readings: the baseline window's readings, then `LOGGING_DAYS` of everyday logging up to today
 * that moves from halfway between their baseline and recent values to their recent values, so graphs show a trend.
 * Sleep is logged daily, body fat every other day, VO₂ every fourth day, waist as a same-value pair and resting heart
 * rate as a wearable average each week, and HbA1c once. `letExpire: "hba1c"` leaves out that recent HbA1c, so the
 * baseline test is the one counting and it expires within the coming week.
 */
export function demoReadings(persona: Persona, season: DemoSeason, today: string, options: { letExpire?: "hba1c" } = {}): DemoReading[] {
  const baseline = readingsFor(persona, { baseline: season.baseline, recent: season.baseline }).filter((spec) => spec.window === "baseline");
  const recent: ReadingSpec[] = [];
  const value = (marker: keyof MarkerValues, step: number) => round1(persona.baseline[marker] + (persona.recent[marker] - persona.baseline[marker]) * (0.5 + (0.5 * step) / (LOGGING_DAYS - 1)));
  for (let step = 0; step < LOGGING_DAYS; step += 1) {
    const date = addDays(today, step - LOGGING_DAYS + 1);
    const at = (time: string) => `${date}T${time}Z`;
    recent.push({ window: "recent", measurement: { marker: "sleep", duration: String(value("sleepHours", step)), unit: "hours", sleepDate: date, onsetMinute: 1380 + (step % 3) * 5, wakeMinute: 420 + (step % 2) * 10, timezoneOffsetMinutes: 0 }, capturedAt: at("07:15:00"), method: "wearable sleep tracker", deviceModel: "Synthetic Band" });
    if (step % 2 === 0) recent.push({ window: "recent", measurement: { marker: "body_fat", value: String(value("bodyFat", step)), unit: "%", conditionKey: "morning-fasted" }, capturedAt: at("06:45:00"), method: "bioimpedance scale", deviceModel: "Synthetic Scale" });
    if (step % 4 === 0) recent.push({ window: "recent", measurement: { marker: "vo2_max", value: String(value("vo2", step)), unit: "ml/kg/min" }, capturedAt: at("07:00:00"), method: "submaximal treadmill test", deviceModel: "Synthetic Tracker" });
    if (step % 7 <= 1) recent.push({ window: "recent", measurement: { marker: "waist_circumference", value: String(value("waistCm", step - (step % 7))), unit: "cm" }, capturedAt: at("07:30:00"), method: "tape at navel" });
    if (step % 7 === 0) recent.push({ window: "recent", measurement: { marker: "resting_heart_rate", value: String(value("restingHr", step)), unit: "bpm" }, capturedAt: at("08:00:00"), method: "Wearable 30-day average", deviceModel: "Synthetic Band" });
    if (step === 1 && options.letExpire !== "hba1c") recent.push({ window: "recent", measurement: { marker: "hba1c", value: String(value("hba1c", step)), unit: "%", labContext: { withinLabRange: true, reliable: true } }, capturedAt: at("09:00:00"), method: "lab venous" });
  }
  return [...baseline, ...recent]
    .map((spec) => ({ ...spec, submittedAt: minutesLater(spec.capturedAt, 10) }))
    .sort((left, right) => Date.parse(left.capturedAt) - Date.parse(right.capturedAt));
}
