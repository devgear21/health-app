import { z } from "zod";

import { calendarDate } from "@/contracts/calendar-date";
import { unweightedActiveMarker, unweightedActiveMarkerMessage } from "@/domain/policies/config";
import { defaultEvidenceRules, maximumWindowDays, minimumWindowDays } from "@/domain/policies/evidence-rules";

const marker = z.enum(["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"]);
const decimal = z.string().regex(/^\d+(?:\.\d+)?$/);
const healthyBand = z.object({
  minimum: decimal.optional(),
  maximum: decimal.optional(),
  minimumInclusive: z.boolean().default(true),
  maximumInclusive: z.boolean().default(true),
}).refine((band) => band.minimum !== undefined || band.maximum !== undefined, "healthy band requires at least one bound")
  .refine((band) => band.minimum === undefined || band.maximum === undefined || Number(band.minimum) <= Number(band.maximum), "healthy band minimum cannot exceed maximum");

const windowRule = z.object({
  windowDays: z.number().int().min(minimumWindowDays, `scoring window must be ${minimumWindowDays}-${maximumWindowDays} days`).max(maximumWindowDays, `scoring window must be ${minimumWindowDays}-${maximumWindowDays} days`),
  minimumReadings: z.number().int().min(1, "minimum readings must be at least 1"),
});
const evidenceRules = z.object({
  vo2: z.object({ singleTest: windowRule, wearable: windowRule }),
  waist_height: windowRule.extend({ maximumSpreadCm: decimal.refine((value) => Number(value) > 0, "waist spread must be positive") }),
  hba1c: windowRule,
  resting_heart_rate: windowRule,
  body_fat: windowRule,
  sleep: windowRule.refine((rule) => rule.minimumReadings <= rule.windowDays, { message: "sleep minimum readings cannot exceed the sleep window", path: ["minimumReadings"] }),
});

export const scoringRulesInput = z.object({
  activation: z.enum(["simulation_only", "official"]),
  activationAllowed: z.boolean().default(false),
  weights: z.record(marker, decimal),
  activeMarkers: z.array(marker).min(1),
  minimumMarkers: z.number().int().min(1).optional(),
  requiredMarkers: z.array(marker).optional(),
  healthShare: decimal,
  improvementShare: decimal,
  progressMode: z.enum(["protected", "capped", "original"]),
  progressGap: decimal,
  maintenanceCredit: decimal,
  referenceVersion: z.string().trim().min(1).max(100),
  lateEntryRule: z.enum(["unranked"]),
  evidencePolicy: z.object({
    sleepMode: z.enum(["duration-only", "combined"]),
    /** @deprecated Older configurations only; the waist evidence rule's maximum spread replaces it. */
    waistMaximumDifferenceCm: decimal.refine((value) => Number(value) > 0, "waist spread must be positive").optional(),
    /** @deprecated Older configurations only; the body fat evidence rule's minimum readings replaces it. */
    bodyFatMinimumCount: z.number().int().positive().optional(),
    /** @deprecated Older configurations only; the HbA1c scoring window replaces it. */
    hba1cTimingToleranceDays: z.number().int().min(0).max(30).optional(),
  }),
  /** Absent in configurations made before evidence rules existed; those are read with the defaults. */
  evidenceRules: evidenceRules.default(defaultEvidenceRules),
  badgePolicy: z.object({
    version: z.string().trim().min(1).max(100),
    verifiedCompletion: z.boolean(),
    healthyMaintenance: z.boolean(),
    personalBest: z.boolean(),
    markerAchievementThreshold: decimal.refine((value) => Number(value) >= 0 && Number(value) <= 100, "marker achievement threshold must be bounded 0-100"),
    weeklyStreak: z.boolean().default(true),
  }).default({ version: "badge-v1", verifiedCompletion: true, healthyMaintenance: true, personalBest: true, markerAchievementThreshold: "90", weeklyStreak: true }),
  healthyBands: z.partialRecord(marker, healthyBand),
}).superRefine((rules, context) => {
  if (rules.minimumMarkers !== undefined && rules.minimumMarkers > rules.activeMarkers.length) {
    context.addIssue({ code: "custom", path: ["minimumMarkers"], message: "minimum markers cannot exceed active markers" });
  }
  for (const requiredMarker of rules.requiredMarkers ?? []) {
    if (!rules.activeMarkers.includes(requiredMarker)) context.addIssue({ code: "custom", path: ["requiredMarkers"], message: "required markers must be active" });
  }
  for (const activeMarker of rules.activeMarkers) {
    if (!rules.healthyBands[activeMarker]) {
      context.addIssue({ code: "custom", path: ["healthyBands", activeMarker], message: "healthy band required for active marker" });
    }
  }
});

/**
 * Rules as an admin saves them: stricter than stored rules. Stored configs are read with scoringRulesInput alone, so
 * one saved before a save-time rule existed still loads unchanged, and the calculation's own validation reports it.
 */
export const newScoringRulesInput = scoringRulesInput.superRefine((rules, context) => {
  const unweighted = unweightedActiveMarker(rules.weights, rules.activeMarkers);
  if (unweighted) context.addIssue({ code: "custom", path: ["weights", unweighted], message: unweightedActiveMarkerMessage(unweighted) });
});

export const createScoringConfigInput = z.object({
  groupId: z.string().uuid(),
  version: z.string().trim().min(1).max(100),
  rules: newScoringRulesInput,
  rationale: z.string().trim().min(1).max(2000),
  correlationId: z.string().uuid(),
});

export const approveScoringConfigInput = z.object({
  groupId: z.string().uuid(),
  configId: z.string().uuid(),
  reason: z.string().trim().min(1).max(1000),
  correlationId: z.string().uuid(),
});

export const freezeScoringConfigInput = z.object({
  groupId: z.string().uuid(),
  configId: z.string().uuid(),
  effectiveFrom: z.coerce.date(),
  reason: z.string().trim().min(1).max(1000),
  correlationId: z.string().uuid(),
});

export const createSeasonInput = z.object({
  groupId: z.string().uuid(),
  configId: z.string().uuid(),
  name: z.string().trim().min(1).max(160),
  startsOn: calendarDate,
  endsOn: calendarDate,
  baselineStartsOn: calendarDate,
  baselineEndsOn: calendarDate,
  correlationId: z.string().uuid(),
});

/** A season runs from startsOn to endsOn; its baseline window sits inside it and closes before the season's last day. */
export function seasonWindowsValid(input: { startsOn: string; endsOn: string; baselineStartsOn: string; baselineEndsOn: string }): boolean {
  return input.startsOn < input.endsOn
    && input.baselineStartsOn >= input.startsOn
    && input.baselineEndsOn >= input.baselineStartsOn
    && input.baselineEndsOn < input.endsOn;
}

export const activateSeasonInput = z.object({
  groupId: z.string().uuid(),
  seasonId: z.string().uuid(),
  reason: z.string().trim().min(1).max(1000),
  correlationId: z.string().uuid(),
});

export const endSeasonInput = z.object({
  groupId: z.string().uuid(),
  seasonId: z.string().uuid(),
  reason: z.string().trim().min(1).max(1000),
  correlationId: z.string().uuid(),
});

export const requestCalculationInput = z.object({
  groupId: z.string().uuid(),
  seasonId: z.string().uuid(),
  cutoffAt: z.coerce.date(),
  correlationId: z.string().uuid(),
});

export const publishCalculationInput = z.object({
  groupId: z.string().uuid(),
  seasonId: z.string().uuid(),
  runId: z.string().uuid(),
  reason: z.string().trim().min(1).max(2000),
  correlationId: z.string().uuid(),
});

export const unpublishCalculationInput = z.object({
  groupId: z.string().uuid(),
  seasonId: z.string().uuid(),
  publicationId: z.string().uuid(),
  reason: z.string().trim().min(1).max(2000),
  correlationId: z.string().uuid(),
});
