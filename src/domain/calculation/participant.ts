import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { evaluateMaintenance, type HealthyBand } from "@/domain/policies/maintenance";
import { resolveBodyFatGoalposts, resolveVo2Target, type FrozenSeasonProfile } from "@/domain/policies/references";
import { aggregateBodyFat, aggregateRestingHeartRate, aggregateSleepDays, aggregateVo2, aggregateWaistDuplicates, type AggregateResult } from "@/domain/evidence/aggregation";
import { classifyComparability, type ComparisonContext } from "@/domain/evidence/comparability";
import { vo2SingleTestMethods } from "@/domain/evidence/methods";
import { selectEvidenceInWindow } from "@/domain/evidence/selection";
import type { EvidenceRules } from "@/domain/policies/evidence-rules";
import { canonical, Decimal } from "@/domain/scoring/decimal";
import { scoreParticipant, type MarkerEvidence, type ParticipantScoreTrace } from "@/domain/scoring/engine";
import { scoreBodyFat, scoreHba1c, scoreRestingHeartRate, scoreVo2, scoreWaistHeight, type ScoreResult } from "@/domain/scoring/markers";
import { sourceMarkers } from "@/domain/policies/markers";
import { addDays, DAY_MS } from "@/domain/dates";

export type CalculationMeasurement = {
  id: string;
  marker: string;
  capturedAt: string;
  submittedAt: string;
  normalizedPayload: Record<string, unknown>;
  originalPayload: Record<string, unknown>;
  normalizedUnit: string;
  method: string;
  deviceModel?: string;
  sourceTimeZone?: string;
  reviewEligible: boolean;
  superseded: boolean;
};

export type EvidencePolicy = { sleepMode: "duration-only" | "combined" };

export type ParticipantCalculationInput = {
  participantId: string;
  config: ScoringConfig;
  referenceVersion: string;
  profile: FrozenSeasonProfile | null;
  evidencePolicy: EvidencePolicy;
  /** Each marker's evidence rule from the frozen scoring configuration: readings needed and scoring window length. */
  evidenceRules: EvidenceRules;
  healthyBands: Partial<Record<MarkerKey, HealthyBand>>;
  measurements: CalculationMeasurement[];
  healthDataWithdrawn?: boolean;
  /** Baseline evidence is selected with the same evidence rules, as of the last day of this window. */
  baselineWindow: { start: string; endExclusive: string };
  /** The day (YYYY-MM-DD, UTC) each marker's scoring window ends on, inclusive. */
  asOf: string;
};

export type ParticipantCalculation = {
  trace: ParticipantScoreTrace;
  baseline: Partial<Record<MarkerKey, MarkerEvidence>>;
  current: Partial<Record<MarkerKey, MarkerEvidence>>;
};

/** What a window's evidence must share with the other window's to be Comparable. Null when the window has no evidence. */
type Signature = Pick<ComparisonContext, "method" | "deviceModel" | "heightVersion" | "condition">;
type Reduced = MarkerEvidence & { signature: Signature | null };

const provisional = (reason: string): Reduced => ({ selectedIds: [], score: null, eligibility: "provisional", comparable: true, maintenanceEligible: false, reasons: [reason], signature: null });

function scored(aggregate: AggregateResult, result: ScoreResult, signature: Signature, reading: string | null = aggregate.value): Reduced {
  if (aggregate.status === "provisional") return { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons };
  const shown = reading === null ? {} : { reading };
  if (result.status === "withheld") return { selectedIds: aggregate.selectedIds, score: null, eligibility: "withheld", comparable: true, maintenanceEligible: false, reasons: result.reasons, signature, ...shown };
  return { selectedIds: aggregate.selectedIds, score: result.score, eligibility: "eligible", comparable: true, maintenanceEligible: false, reasons: result.flags, signature, ...shown };
}

function text(payload: Record<string, unknown>, key: string): string | undefined {
  const value = payload[key];
  return typeof value === "string" && value.length ? value : undefined;
}

function boolean(payload: Record<string, unknown>, key: string): boolean | undefined {
  const value = payload[key];
  return typeof value === "boolean" ? value : undefined;
}

function number(payload: Record<string, unknown>, key: string): number | undefined {
  const value = payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function localDate(measurement: CalculationMeasurement): string {
  const explicit = text(measurement.originalPayload, "sleepDate");
  if (explicit && /^\d{4}-\d{2}-\d{2}$/.test(explicit)) return explicit;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: measurement.sourceTimeZone ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(measurement.capturedAt));
  } catch {
    return measurement.capturedAt.slice(0, 10);
  }
}

const utcDay = (instant: string) => new Date(Date.parse(instant)).toISOString().slice(0, 10);
const endOf = (asOf: string) => `${addDays(asOf, 1)}T00:00:00Z`;

/** Scoring window length for one measurement: VO₂ single tests and wearable estimates have their own windows. */
function windowDaysFor(marker: MarkerKey, measurement: CalculationMeasurement, rules: EvidenceRules): number {
  if (marker === "vo2") return vo2SingleTestMethods.includes(measurement.method) ? rules.vo2.singleTest.windowDays : rules.vo2.wearable.windowDays;
  return rules[marker].windowDays;
}

/** Eligible, not superseded measurements inside the window of `days` days ending just before `endExclusive`. */
function inWindow(measurements: CalculationMeasurement[], endExclusive: string, days: number): CalculationMeasurement[] {
  return selectEvidenceInWindow(measurements, new Date(Date.parse(endExclusive) - days * DAY_MS).toISOString(), endExclusive);
}

/** Every run of `size` time-adjacent readings, oldest first; none when there are fewer than `size`. */
function consecutiveSets<T>(readings: T[], size: number): T[][] {
  return readings.length >= size ? Array.from({ length: readings.length - size + 1 }, (_, start) => readings.slice(start, start + size)) : [];
}

function evaluateMarker(marker: MarkerKey, all: CalculationMeasurement[], endExclusive: string, input: ParticipantCalculationInput): Reduced {
  const profile = input.profile;
  if (!profile) return provisional("scoring_profile_missing");
  const rules = input.evidenceRules;
  const own = all.filter((measurement) => measurement.marker === sourceMarkers[marker]);
  if (marker === "vo2") return evaluateVo2(own, endExclusive, input, profile);
  const selected = inWindow(own, endExclusive, rules[marker].windowDays);
  if (!selected.length) return provisional(`${marker}_evidence_missing`);

  if (marker === "waist_height") {
    // Latest qualifying evidence wins: of every set of consecutive duplicates in the window, the newest one that is
    // eligible on its own (same protocol, within the spread). With none, the newest set reports why it was blocked.
    const { minimumReadings, maximumSpreadCm } = rules.waist_height;
    const aggregateSet = (readings: CalculationMeasurement[]) => aggregateWaistDuplicates(readings.map((reading) => ({ id: reading.id, capturedAt: reading.capturedAt, waistCm: text(reading.normalizedPayload, "value") ?? "0", protocol: reading.method, heightCm: profile.verifiedHeightCm, heightProfileVersion: profile.heightVersion })), maximumSpreadCm, minimumReadings);
    const newestFirst = consecutiveSets(selected, minimumReadings).reverse();
    const chosen = newestFirst.find((set) => aggregateSet(set).status === "eligible") ?? newestFirst[0] ?? selected;
    const aggregate = aggregateSet(chosen);
    return aggregate.status === "provisional" ? { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons } : scored(aggregate, scoreWaistHeight(aggregate.value, profile.verifiedHeightCm), { method: chosen[0]!.method, heightVersion: profile.heightVersion }, canonical(new Decimal(aggregate.value).div(profile.verifiedHeightCm)));
  }
  if (marker === "hba1c") {
    if (selected.length < rules.hba1c.minimumReadings) return provisional("hba1c_minimum_readings");
    const reading = selected.at(-1)!;
    const context = reading.originalPayload.labContext;
    if (!context || typeof context !== "object" || Array.isArray(context)) return provisional("hba1c_context_missing");
    const value = text(reading.normalizedPayload, "value");
    if (!value) return provisional("hba1c_value_missing");
    const aggregate: AggregateResult = { status: "eligible", value, selectedIds: [reading.id] };
    const typed = context as Record<string, unknown>;
    return scored(aggregate, scoreHba1c(value, { withinLabRange: boolean(typed, "withinLabRange") === true, reliable: boolean(typed, "reliable"), knownDiabetes: boolean(typed, "knownDiabetes"), pregnant: boolean(typed, "pregnant") }), { method: reading.method, deviceModel: reading.deviceModel });
  }
  if (marker === "resting_heart_rate") {
    const aggregate = aggregateRestingHeartRate(selected.map((reading) => ({ id: reading.id, capturedAt: reading.capturedAt, date: localDate(reading), value: text(reading.normalizedPayload, "value") ?? "0", method: reading.method, deviceModel: reading.deviceModel })), rules.resting_heart_rate.minimumReadings);
    if (aggregate.status === "provisional") return { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons };
    const used = selected.find((reading) => reading.id === aggregate.selectedIds[0])!;
    return scored(aggregate, scoreRestingHeartRate(aggregate.value), { method: used.method, deviceModel: used.deviceModel });
  }
  if (marker === "body_fat") {
    if (selected.some((reading) => !text(reading.originalPayload, "conditionKey"))) return provisional("body_fat_condition_missing");
    const aggregate = aggregateBodyFat(selected.map((reading) => ({ id: reading.id, capturedAt: reading.capturedAt, percent: text(reading.normalizedPayload, "value") ?? "0", method: reading.method, instrument: reading.deviceModel ?? "", conditionKey: text(reading.originalPayload, "conditionKey")! })), rules.body_fat.minimumReadings);
    if (aggregate.status === "provisional") return { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons };
    const goalposts = resolveBodyFatGoalposts(profile);
    if (goalposts.status === "outside_scope") return provisional(goalposts.reason);
    return scored(aggregate, scoreBodyFat(aggregate.value, goalposts), { method: selected[0]!.method, deviceModel: selected[0]!.deviceModel, condition: text(selected[0]!.originalPayload, "conditionKey") });
  }
  const aggregate = aggregateSleepDays(selected.map((reading) => ({ id: reading.id, date: localDate(reading), durationHours: Number(text(reading.normalizedPayload, "durationHours")), onsetMinute: number(reading.originalPayload, "onsetMinute"), wakeMinute: number(reading.originalPayload, "wakeMinute"), timezoneOffsetMinutes: number(reading.originalPayload, "timezoneOffsetMinutes"), shiftWork: boolean(reading.originalPayload, "shiftWork") })), input.evidencePolicy.sleepMode, { minimumDays: rules.sleep.minimumReadings, windowDays: rules.sleep.windowDays });
  if (aggregate.status === "provisional") return { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons };
  const nights = selected.filter((reading) => aggregate.selectedIds.includes(reading.id));
  const averageHours = canonical(Decimal.sum(...nights.map((reading) => new Decimal(text(reading.normalizedPayload, "durationHours") ?? "0"))).div(nights.length));
  // Comparable only when every night used shares one method and device. A mixed method or device names the window's
  // own nights, so it never matches a single-device window, nor a mixed window built from different nights.
  const shared = (values: string[]) => new Set(values).size === 1 ? values[0]! : `mixed|${nights.map((reading) => reading.id).join(",")}`;
  const signature = { method: shared(nights.map((reading) => reading.method)), deviceModel: shared(nights.map((reading) => reading.deviceModel ?? "")) };
  return scored(aggregate, { status: "eligible", score: aggregate.value, flags: [] }, signature, averageHours);
}

/**
 * Whether the scoring window's evidence is Comparable with the baseline's, and if not, what differs. A window without
 * evidence matches only another window without evidence, with no reason: that marker is already reported as missing.
 */
function compareWindows(marker: MarkerKey, baseline: Signature | null, current: Signature | null, input: ParticipantCalculationInput): { comparable: boolean; reasons: string[] } {
  if (!baseline || !current) return { comparable: baseline === current, reasons: [] };
  const context = (signature: Signature): ComparisonContext => ({ normalizedUnit: marker, ...signature, profileVersion: input.profile?.profileVersion ?? "", referenceVersion: input.referenceVersion });
  return classifyComparability(context(baseline), context(current));
}

function evaluateVo2(own: CalculationMeasurement[], endExclusive: string, input: ParticipantCalculationInput, profile: FrozenSeasonProfile): Reduced {
  const rule = input.evidenceRules.vo2;
  const tests = inWindow(own.filter((reading) => vo2SingleTestMethods.includes(reading.method)), endExclusive, rule.singleTest.windowDays);
  const wearables = inWindow(own.filter((reading) => !vo2SingleTestMethods.includes(reading.method)), endExclusive, rule.wearable.windowDays);
  if (!tests.length && !wearables.length) return provisional("vo2_evidence_missing");
  // Latest qualifying evidence wins. The candidates are every set of consecutive single tests that meets the single-test
  // rule, and each same-method, same-device wearable series (Comparable readings) that meets the wearable rule. Of those
  // that are eligible on their own, the one with the newest reading is used; readings in no eligible set are ignored.
  type Candidate = { kind: "test" | "wearable"; readings: CalculationMeasurement[] };
  const testMinimum = rule.singleTest.minimumReadings;
  const testSets = consecutiveSets(tests, testMinimum);
  const deviceSeries = new Map<string, CalculationMeasurement[]>();
  for (const reading of wearables) {
    const key = `${reading.method}|${reading.deviceModel ?? ""}`;
    deviceSeries.set(key, [...(deviceSeries.get(key) ?? []), reading]);
  }
  const candidates: Candidate[] = [
    ...testSets.map((readings) => ({ kind: "test" as const, readings })),
    ...[...deviceSeries.values()].filter((series) => series.length >= rule.wearable.minimumReadings).map((readings) => ({ kind: "wearable" as const, readings })),
  ];
  const aggregateCandidate = ({ kind, readings }: Candidate) => aggregateVo2(readings.map((reading) => ({ id: reading.id, capturedAt: reading.capturedAt, value: text(reading.normalizedPayload, "value") ?? "0", method: reading.method, deviceModel: reading.deviceModel })), { wearableMinimumReadings: rule.wearable.minimumReadings, maximumSpanDays: kind === "test" ? rule.singleTest.windowDays : rule.wearable.windowDays });
  const newest = ({ readings }: Candidate) => Date.parse(readings.at(-1)!.capturedAt);
  const seriesKey = ({ readings }: Candidate) => `${readings[0]!.method}|${readings[0]!.deviceModel ?? ""}`;
  const eligible = candidates.flatMap((candidate) => {
    const aggregate = aggregateCandidate(candidate);
    return aggregate.status === "eligible" ? [{ ...candidate, aggregate }] : [];
  })
    // On the same newest reading a single test beats a wearable series, then the longer series, then the series key,
    // so the choice never depends on the order the evidence arrived in.
    .sort((left, right) => newest(right) - newest(left) || Number(right.kind === "test") - Number(left.kind === "test")
      || right.readings.length - left.readings.length || seriesKey(left).localeCompare(seriesKey(right)));
  const best = eligible[0];
  if (!best) {
    // Nothing is eligible: report why from the newest test set, or else from all wearables together, so the reason
    // names what blocked the evidence (too few readings, a method or device mismatch, or a span that is too long).
    const blocked = testSets.at(-1) ? aggregateCandidate({ kind: "test", readings: testSets.at(-1)! }) : wearables.length ? aggregateCandidate({ kind: "wearable", readings: wearables }) : null;
    return blocked?.status === "provisional" ? { ...provisional(blocked.reasons[0]!), reasons: blocked.reasons } : provisional("vo2_minimum_readings");
  }
  const { readings: chosen, aggregate } = best;
  const target = resolveVo2Target(profile);
  if (target.status === "outside_scope") return provisional(target.reason);
  return scored(aggregate, scoreVo2(aggregate.value, target.target), { method: chosen[0]!.method, deviceModel: chosen[0]!.deviceModel });
}

const qualifies = (result: Reduced) => result.eligibility !== "provisional";

/**
 * The first as-of date after `asOf` on which the marker stops qualifying if no new evidence arrives, with the window
 * length of the evidence leaving that day (the longest, if readings with different windows leave together).
 */
function expiryDate(marker: MarkerKey, known: CalculationMeasurement[], asOf: string, input: ParticipantCalculationInput): { expiresOn: string; expiryWindowDays: number } | undefined {
  const own = known.filter((measurement) => measurement.marker === sourceMarkers[marker] && measurement.reviewEligible && !measurement.superseded);
  // A measurement leaves its window its window length after its capture day; only those days can change the result.
  const leaving = new Map<string, number>();
  for (const measurement of own) {
    const windowDays = windowDaysFor(marker, measurement, input.evidenceRules);
    const day = addDays(utcDay(measurement.capturedAt), windowDays);
    leaving.set(day, Math.max(leaving.get(day) ?? 0, windowDays));
  }
  const expiresOn = [...leaving.keys()].filter((day) => day > asOf).sort().find((day) => !qualifies(evaluateMarker(marker, known, endOf(day), input)));
  return expiresOn ? { expiresOn, expiryWindowDays: leaving.get(expiresOn)! } : undefined;
}

/** The marker evaluated over its Scoring Window as of `input.asOf`, with when it expires (or expired). */
function evaluateScoringWindow(marker: MarkerKey, input: ParticipantCalculationInput): Reduced {
  const endExclusive = endOf(input.asOf);
  const known = input.measurements.filter((measurement) => Date.parse(measurement.capturedAt) < Date.parse(endExclusive));
  const result = evaluateMarker(marker, known, endExclusive, input);
  if (qualifies(result)) {
    const expiry = expiryDate(marker, known, input.asOf, input);
    return expiry ? { ...result, ...expiry } : result;
  }
  // Expired: the marker qualified as of its latest evidence, but that evidence has since left its scoring window.
  const latest = selectEvidenceInWindow(known.filter((measurement) => measurement.marker === sourceMarkers[marker]), "1970-01-01T00:00:00Z", endExclusive).at(-1);
  if (!latest) return result;
  const latestDay = utcDay(latest.capturedAt);
  if (!qualifies(evaluateMarker(marker, known, endOf(latestDay), input))) return result;
  const expiry = expiryDate(marker, known, latestDay, input);
  return expiry && expiry.expiresOn <= input.asOf ? { ...provisional(`${marker}_evidence_expired`), ...expiry } : result;
}

export function calculateParticipant(input: ParticipantCalculationInput): ParticipantCalculation {
  if (input.healthDataWithdrawn) {
    return { baseline: {}, current: {}, trace: { configVersion: input.config.version, status: "provisional", reasons: ["health_data_consent_withdrawn"], markers: {}, healthScore: null, improvementScore: null, overallScore: null } };
  }
  const baseline: Partial<Record<MarkerKey, Reduced>> = {};
  const current: Partial<Record<MarkerKey, Reduced>> = {};
  for (const marker of input.config.activeMarkers) {
    // Baseline evidence deliberately ignores baselineWindow.start: a pre-season reading (e.g. a slow test) counts as baseline (spec story 9).
    const baselineValue = evaluateMarker(marker, input.measurements, input.baselineWindow.endExclusive, input);
    const currentValue = evaluateScoringWindow(marker, input);
    const comparability = compareWindows(marker, baselineValue.signature, currentValue.signature, input);
    currentValue.comparable = comparability.comparable;
    if (!comparability.comparable) {
      currentValue.reasons.push(...comparability.reasons);
      currentValue.comparabilityReasons = comparability.reasons;
    }
    const band = input.healthyBands[marker];
    if (band && baselineValue.score !== null && currentValue.score !== null) currentValue.maintenanceEligible = evaluateMaintenance({ baselineValue: baselineValue.score, currentValue: currentValue.score, baselineEligible: baselineValue.eligibility === "eligible", currentEligible: currentValue.eligibility === "eligible", comparable: currentValue.comparable }, band).eligible;
    baseline[marker] = baselineValue;
    current[marker] = currentValue;
  }
  return { baseline, current, trace: scoreParticipant({ config: input.config, baseline, current }) };
}
