import { createHash } from "node:crypto";

export type InvitationEvaluation =
  | { allowed: true }
  | { allowed: false; reason: "accepted" | "revoked" | "expired" | "email_mismatch" };

type InvitationCandidate = {
  recipientEmail: string;
  candidateEmail: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  now: Date;
};

export function normalizeInvitationEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function evaluateInvitation(candidate: InvitationCandidate): InvitationEvaluation {
  if (candidate.acceptedAt) return { allowed: false, reason: "accepted" };
  if (candidate.revokedAt) return { allowed: false, reason: "revoked" };
  if (candidate.expiresAt.getTime() <= candidate.now.getTime()) return { allowed: false, reason: "expired" };
  if (normalizeInvitationEmail(candidate.recipientEmail) !== normalizeInvitationEmail(candidate.candidateEmail)) {
    return { allowed: false, reason: "email_mismatch" };
  }
  return { allowed: true };
}
