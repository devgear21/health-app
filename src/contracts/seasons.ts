import { z } from "zod";

const marker = z.enum(["vo2", "waist_height", "hba1c", "blood_pressure", "body_fat", "sleep"]);
const decimal = z.string().regex(/^\d+(?:\.\d+)?$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const healthyBand = z.object({
  minimum: decimal.optional(),
  maximum: decimal.optional(),
  minimumInclusive: z.boolean().default(true),
  maximumInclusive: z.boolean().default(true),
}).refine((band) => band.minimum !== undefined || band.maximum !== undefined, "healthy band requires at least one bound")
  .refine((band) => band.minimum === undefined || band.maximum === undefined || Number(band.minimum) <= Number(band.maximum), "healthy band minimum cannot exceed maximum");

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
    waistMaximumDifferenceCm: decimal.refine((value) => Number(value) > 0, "waist spread must be positive"),
    bodyFatMinimumCount: z.number().int().positive(),
    hba1cTimingToleranceDays: z.number().int().min(0).max(30),
  }),
  badgePolicy: z.object({
    version: z.string().trim().min(1).max(100),
    verifiedCompletion: z.boolean(),
    healthyMaintenance: z.boolean(),
    personalBest: z.boolean(),
    markerAchievementThreshold: decimal.refine((value) => Number(value) >= 0 && Number(value) <= 100, "marker achievement threshold must be bounded 0-100"),
    categoryMinimumEligible: z.number().int().min(2).max(100),
  }).default({ version: "badge-v1", verifiedCompletion: true, healthyMaintenance: true, personalBest: true, markerAchievementThreshold: "90", categoryMinimumEligible: 2 }),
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

export const createScoringConfigInput = z.object({
  groupId: z.string().uuid(),
  version: z.string().trim().min(1).max(100),
  rules: scoringRulesInput,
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
  startsOn: isoDate,
  endsOn: isoDate,
  baselineStartsOn: isoDate,
  baselineEndsOn: isoDate,
  endpointStartsOn: isoDate,
  endpointEndsOn: isoDate,
  correlationId: z.string().uuid(),
});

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
