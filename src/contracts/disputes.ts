import { z } from "zod";

export const createDisputeInput = z.object({
  kind: z.enum(["correction_request", "evidence_dispute"]),
  measurementId: z.string().uuid().optional(),
  subject: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(4000),
  correlationId: z.string().uuid(),
});

export const respondToDisputeInput = z.object({
  groupId: z.string().uuid(),
  disputeId: z.string().uuid(),
  action: z.enum(["responded", "resolved"]),
  message: z.string().trim().min(1).max(4000),
  correlationId: z.string().uuid(),
});
