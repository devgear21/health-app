import { z } from "zod";

export const createDeletionRequestInput = z.object({
  reason: z.string().trim().min(1).max(1_000),
  correlationId: z.string().uuid(),
});

export const resolveDeletionRequestInput = z.object({
  groupId: z.string().uuid(),
  requestId: z.string().uuid(),
  outcome: z.enum(["approved_for_execution", "retained_under_exception", "request_invalid"]),
  rationale: z.string().trim().min(1).max(2_000),
  correlationId: z.string().uuid(),
});

export const executeDeletionRequestInput = z.object({
  groupId: z.string().uuid(),
  requestId: z.string().uuid(),
  policyVersion: z.string().trim().min(1).max(100),
  confirmation: z.literal("ERASE_APPROVED_PARTICIPANT_DATA"),
  correlationId: z.string().uuid(),
});
