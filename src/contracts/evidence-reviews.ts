import { z } from "zod";

export const recordEvidenceReviewInput = z.object({
  groupId: z.string().uuid(),
  measurementId: z.string().uuid(),
  decision: z.enum(["eligible", "rejected", "not_comparable", "outside_scope"]),
  reason: z.string().trim().min(1).max(1000),
  flags: z.array(z.string().trim().min(1).max(100)).max(20).default([])
    .transform((flags) => [...new Set(flags)].sort()),
  correlationId: z.string().uuid(),
});
