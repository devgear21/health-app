import type { MarkerKey, ScoringConfig } from "@/domain/policies/config";
import { evaluateMaintenance, type HealthyBand } from "@/domain/policies/maintenance";
import { resolveBodyFatAnchors, resolveVo2Target, type FrozenSeasonProfile } from "@/domain/policies/references";
import { aggregateBloodPressure, aggregateBodyFat, aggregateSleepDays, aggregateVo2, aggregateWaistDuplicates, type AggregateResult } from "@/domain/evidence/aggregation";
import { classifyComparability } from "@/domain/evidence/comparability";
import { selectEvidenceInWindow } from "@/domain/evidence/selection";
import { classifyHba1cTiming } from "@/domain/evidence/windows";
import { canonical, Decimal } from "@/domain/scoring/decimal";
import { scoreParticipant, type MarkerEvidence, type ParticipantScoreTrace } from "@/domain/scoring/engine";
import { scoreBloodPressure, scoreBodyFat, scoreHba1c, scoreVo2, scoreWaistHeight, type ScoreResult } from "@/domain/scoring/markers";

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

export type EvidencePolicy = {
  sleepMode: "duration-only" | "combined";
  waistMaximumDifferenceCm: string;
  bodyFatMinimumCount: number;
  hba1cTimingToleranceDays: number;
};

export type ParticipantCalculationInput = {
  participantId: string;
  config: ScoringConfig;
  referenceVersion: string;
  profile: FrozenSeasonProfile | null;
  evidencePolicy: EvidencePolicy;
  healthyBands: Partial<Record<MarkerKey, HealthyBand>>;
  measurements: CalculationMeasurement[];
  healthDataWithdrawn?: boolean;
  baselineWindow: { start: string; endExclusive: string };
  currentWindow: { start: string; endExclusive: string };
};

export type ParticipantCalculation = {
  trace: ParticipantScoreTrace;
  baseline: Partial<Record<MarkerKey, MarkerEvidence>>;
  current: Partial<Record<MarkerKey, MarkerEvidence>>;
};

type Reduced = MarkerEvidence & { signature: string };

const provisional = (reason: string): Reduced => ({ selectedIds: [], score: null, eligibility: "provisional", comparable: true, maintenanceEligible: false, reasons: [reason], signature: "" });

function scored(aggregate: AggregateResult, result: ScoreResult, signature: string, reading: string | null = aggregate.value): Reduced {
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

function candidates(measurements: CalculationMeasurement[], marker: string, window: { start: string; endExclusive: string }) {
  return selectEvidenceInWindow(measurements.filter((measurement) => measurement.marker === marker), window.start, window.endExclusive);
}

function reduceMarker(marker: MarkerKey, all: CalculationMeasurement[], window: { start: string; endExclusive: string }, input: ParticipantCalculationInput): Reduced {
  const profile = input.profile;
  if (!profile) return provisional("scoring_profile_missing");
  const sourceMarker = { vo2: "vo2_max", waist_height: "waist_circumference", hba1c: "hba1c", blood_pressure: "blood_pressure", body_fat: "body_fat", sleep: "sleep" }[marker];
  let selected = candidates(all, sourceMarker, window);

  if (marker === "hba1c") {
    selected = all.filter((measurement) => measurement.marker === sourceMarker && measurement.reviewEligible && !measurement.superseded &&
      classifyHba1cTiming(measurement.capturedAt.slice(0, 10), window, input.evidencePolicy.hba1cTimingToleranceDays).eligible)
      .sort((left, right) => left.capturedAt.localeCompare(right.capturedAt) || left.id.localeCompare(right.id));
  }
  if (!selected.length) return provisional(`${marker}_evidence_missing`);

  if (marker === "vo2") {
    const aggregate = aggregateVo2(selected.map((reading) => ({ id: reading.id, capturedAt: reading.capturedAt, value: text(reading.normalizedPayload, "value") ?? "0", method: reading.method, deviceModel: reading.deviceModel })));
    if (aggregate.status === "provisional") return { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons };
    const target = resolveVo2Target(profile);
    if (target.status === "outside_scope") return provisional(target.reason);
    return scored(aggregate, scoreVo2(aggregate.value, target.target), `vo2|${selected[0]!.method}|${selected[0]!.deviceModel ?? ""}|${profile.profileVersion}`);
  }
  if (marker === "waist_height") {
    const aggregate = aggregateWaistDuplicates(selected.map((reading) => ({ id: reading.id, capturedAt: reading.capturedAt, waistCm: text(reading.normalizedPayload, "value") ?? "0", protocol: reading.method, heightCm: profile.verifiedHeightCm, heightProfileVersion: profile.heightVersion })), input.evidencePolicy.waistMaximumDifferenceCm);
    return aggregate.status === "provisional" ? { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons } : scored(aggregate, scoreWaistHeight(aggregate.value, profile.verifiedHeightCm), `waist|${selected[0]!.method}|${profile.heightVersion}`, canonical(new Decimal(aggregate.value).div(profile.verifiedHeightCm)));
  }
  if (marker === "hba1c") {
    const reading = selected.at(-1)!;
    const context = reading.originalPayload.labContext;
    if (!context || typeof context !== "object" || Array.isArray(context)) return provisional("hba1c_context_missing");
    const value = text(reading.normalizedPayload, "value");
    if (!value) return provisional("hba1c_value_missing");
    const aggregate: AggregateResult = { status: "eligible", value, selectedIds: [reading.id] };
    const typed = context as Record<string, unknown>;
    return scored(aggregate, scoreHba1c(value, { withinLabRange: boolean(typed, "withinLabRange") === true, reliable: boolean(typed, "reliable"), knownDiabetes: boolean(typed, "knownDiabetes"), pregnant: boolean(typed, "pregnant") }), `hba1c|${reading.method}|${reading.deviceModel ?? ""}`);
  }
  if (marker === "blood_pressure") {
    const dates = [...new Set(selected.map(localDate))].sort();
    const start = dates.find((date) => [0, 1, 2, 3].every((offset) => dates.includes(new Date(Date.parse(`${date}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10))));
    if (!start) return provisional("blood_pressure_incomplete_four_day_block");
    const blockDates = [0, 1, 2, 3].map((offset) => new Date(Date.parse(`${start}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10));
    const readings = selected.filter((reading) => blockDates.includes(localDate(reading))).map((reading) => ({ id: reading.id, capturedAt: reading.capturedAt, systolic: text(reading.normalizedPayload, "systolic") ?? "0", diastolic: text(reading.normalizedPayload, "diastolic") ?? "0", day: blockDates.indexOf(localDate(reading)) + 1 }));
    const aggregate = aggregateBloodPressure(readings);
    return aggregate.status === "provisional" ? { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons } : scored(aggregate, scoreBloodPressure(aggregate.systolic!, aggregate.diastolic!), `bp|${selected[0]!.method}|${selected[0]!.deviceModel ?? ""}`);
  }
  if (marker === "body_fat") {
    if (selected.some((reading) => !text(reading.originalPayload, "conditionKey"))) return provisional("body_fat_condition_missing");
    const aggregate = aggregateBodyFat(selected.map((reading) => ({ id: reading.id, capturedAt: reading.capturedAt, percent: text(reading.normalizedPayload, "value") ?? "0", method: reading.method, instrument: reading.deviceModel ?? "", conditionKey: text(reading.originalPayload, "conditionKey")! })), input.evidencePolicy.bodyFatMinimumCount);
    if (aggregate.status === "provisional") return { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons };
    const anchors = resolveBodyFatAnchors(profile);
    if (anchors.status === "outside_scope") return provisional(anchors.reason);
    return scored(aggregate, scoreBodyFat(aggregate.value, anchors), `body_fat|${selected[0]!.method}|${selected[0]!.deviceModel ?? ""}|${text(selected[0]!.originalPayload, "conditionKey")}`);
  }
  const aggregate = aggregateSleepDays(selected.map((reading) => ({ id: reading.id, date: localDate(reading), durationHours: Number(text(reading.normalizedPayload, "durationHours")), onsetMinute: number(reading.originalPayload, "onsetMinute"), wakeMinute: number(reading.originalPayload, "wakeMinute"), timezoneOffsetMinutes: number(reading.originalPayload, "timezoneOffsetMinutes"), shiftWork: boolean(reading.originalPayload, "shiftWork") })), input.evidencePolicy.sleepMode);
  if (aggregate.status === "provisional") return { ...provisional(aggregate.reasons[0]!), reasons: aggregate.reasons };
  const averageHours = canonical(Decimal.sum(...selected.filter((reading) => aggregate.selectedIds.includes(reading.id)).map((reading) => new Decimal(text(reading.normalizedPayload, "durationHours") ?? "0"))).div(aggregate.selectedIds.length));
  return scored(aggregate, { status: "eligible", score: aggregate.value, flags: [] }, `sleep|${selected[0]!.method}|${selected[0]!.deviceModel ?? ""}`, averageHours);
}

export function calculateParticipant(input: ParticipantCalculationInput): ParticipantCalculation {
  if (input.healthDataWithdrawn) {
    return { baseline: {}, current: {}, trace: { configVersion: input.config.version, status: "provisional", reasons: ["health_data_consent_withdrawn"], markers: {}, healthScore: null, improvementScore: null, overallScore: null } };
  }
  const baseline: Partial<Record<MarkerKey, Reduced>> = {};
  const current: Partial<Record<MarkerKey, Reduced>> = {};
  for (const marker of input.config.activeMarkers) {
    const baselineValue = reduceMarker(marker, input.measurements, input.baselineWindow, input);
    const currentValue = reduceMarker(marker, input.measurements, input.currentWindow, input);
    const comparability = classifyComparability({ normalizedUnit: marker, method: baselineValue.signature, profileVersion: input.profile?.profileVersion ?? "", referenceVersion: input.referenceVersion }, { normalizedUnit: marker, method: currentValue.signature, profileVersion: input.profile?.profileVersion ?? "", referenceVersion: input.referenceVersion });
    currentValue.comparable = comparability.comparable;
    if (!comparability.comparable) currentValue.reasons.push(...comparability.reasons);
    const band = input.healthyBands[marker];
    if (band && baselineValue.score !== null && currentValue.score !== null) currentValue.maintenanceEligible = evaluateMaintenance({ baselineValue: baselineValue.score, currentValue: currentValue.score, baselineEligible: baselineValue.eligibility === "eligible", currentEligible: currentValue.eligibility === "eligible", comparable: currentValue.comparable }, band).eligible;
    baseline[marker] = baselineValue;
    current[marker] = currentValue;
  }
  return { baseline, current, trace: scoreParticipant({ config: input.config, baseline, current }) };
}
