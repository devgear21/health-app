import { z } from "zod";

export const acceptInvitationInput = z.object({
  token: z.string().min(32).max(512),
  email: z.string().trim().email().max(320),
  password: z.string().min(8).max(128),
  alias: z.string().trim().min(1).max(80),
  timeZone: z.string().trim().min(1).max(100).refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  }, "Invalid IANA time zone"),
  correlationId: z.string().uuid(),
});

export type AcceptInvitationInput = z.infer<typeof acceptInvitationInput>;

export const issueInvitationInput = z.object({
  groupId: z.string().uuid(),
  recipientEmail: z.string().trim().email().max(320),
  expiresAt: z.coerce.date(),
  correlationId: z.string().uuid(),
});

export type IssueInvitationInput = z.infer<typeof issueInvitationInput>;

export const revokeInvitationInput = z.object({
  groupId: z.string().uuid(),
  invitationId: z.string().uuid(),
  correlationId: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
});

export type RevokeInvitationInput = z.infer<typeof revokeInvitationInput>;
