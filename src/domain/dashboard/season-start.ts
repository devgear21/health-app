import { restingHeartRateSummaryMethods, vo2SingleTestMethods } from "@/domain/evidence/methods";
import type { MarkerKey } from "@/domain/policies/config";
import type { EvidenceRules } from "@/domain/policies/evidence-rules";
import { sourceMarkers } from "@/domain/policies/markers";
import { DAY_MS } from "@/domain/dates";

/** A participant's counting reading (not superseded, not rejected), as stored: source marker name, method and capture time. */
export type ChecklistReading = { marker: string; method: string; capturedAt: string };
/** One line of the "Season starting" checklist: whether the marker has enough for a baseline, and if not what it still needs. */
export type ChecklistItem = { marker: MarkerKey; done: boolean; needs: string | null };
/** What a participant sees while the season is starting: when live standings begin and their baseline checklist (null for a viewer with no participant). */
export type SeasonStart = { seasonName: string; baselineEndsOn: string; liveFrom: string; checklist: ChecklistItem[] | null };


/** Before the baseline window closes there are no live standings; participants see the "Season starting" checklist instead. */
export function seasonStarting(input: { baselineEndsOn: string; today: string }): boolean {
  return input.today <= input.baselineEndsOn;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
/** "3 readings" when nothing is recorded yet, "1 more reading" once some are. */
const remaining = (have: number, need: number, noun: string) => (have === 0 ? plural(need, noun) : `${need - have} more ${need - have === 1 ? noun : `${noun}s`}`);
const distinctDays = (readings: ChecklistReading[]) => new Set(readings.map((reading) => reading.capturedAt.slice(0, 10))).size;

/**
 * What each active marker still needs for a baseline: the counting readings inside the marker's scoring window as of the
 * last day of the baseline window, against the season's evidence rules. A guide for the participant, not a score: the
 * calculation still checks matching devices, waist spread and the rest.
 */
export function baselineChecklist(input: { activeMarkers: MarkerKey[]; evidenceRules: EvidenceRules; baselineEndsOn: string; readings: ChecklistReading[] }): ChecklistItem[] {
  const endExclusive = Date.parse(`${input.baselineEndsOn}T00:00:00Z`) + DAY_MS;
  const inWindow = (marker: MarkerKey, windowDays: number, methods?: (method: string) => boolean) => input.readings.filter((reading) => {
    const at = Date.parse(reading.capturedAt);
    return reading.marker === sourceMarkers[marker] && at < endExclusive && at >= endExclusive - windowDays * DAY_MS && (!methods || methods(reading.method));
  });
  const rules = input.evidenceRules;
  return input.activeMarkers.map((marker): ChecklistItem => {
    const item = (have: number, need: number, noun: string, alternative?: string): ChecklistItem => have >= need
      ? { marker, done: true, needs: null }
      : { marker, done: false, needs: alternative ? `${alternative}, or ${remaining(have, need, noun)}` : remaining(have, need, noun) };
    if (marker === "vo2") {
      const tests = inWindow(marker, rules.vo2.singleTest.windowDays, (method) => vo2SingleTestMethods.includes(method)).length;
      if (tests >= rules.vo2.singleTest.minimumReadings) return { marker, done: true, needs: null };
      return item(inWindow(marker, rules.vo2.wearable.windowDays, (method) => !vo2SingleTestMethods.includes(method)).length, rules.vo2.wearable.minimumReadings, "watch reading", "A laboratory or treadmill test");
    }
    if (marker === "resting_heart_rate") {
      const rule = rules.resting_heart_rate;
      if (inWindow(marker, rule.windowDays, (method) => restingHeartRateSummaryMethods.includes(method)).length) return { marker, done: true, needs: null };
      return item(distinctDays(inWindow(marker, rule.windowDays, (method) => !restingHeartRateSummaryMethods.includes(method))), rule.minimumReadings, "morning pulse reading", "A watch 30-day average");
    }
    if (marker === "sleep") return item(distinctDays(inWindow(marker, rules.sleep.windowDays)), rules.sleep.minimumReadings, "night");
    const nouns = { waist_height: "measurement", hba1c: "test result", body_fat: "reading" } as const;
    return item(inWindow(marker, rules[marker].windowDays).length, rules[marker].minimumReadings, nouns[marker]);
  });
}
