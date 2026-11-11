import { createHash } from "node:crypto";

import { normalizeInvitationEmail } from "@/domain/auth/invitations";

export type AuthEmailKind = "verification" | "password_reset" | "invitation";

export function buildAuthEmail(kind: AuthEmailKind, recipientEmail: string, url: string) {
  const content = kind === "verification" ? {
        subject: "Verify your Health Leaderboard email",
        textBody: `Verify your email address by opening this link: ${url}`,
      } : kind === "password_reset" ? {
        subject: "Reset your Health Leaderboard password",
        textBody: `Reset your password by opening this link: ${url}`,
      } : {
        subject: "You're invited to Health Leaderboard",
        textBody: `Accept your private Health Leaderboard invitation by opening this link: ${url}`,
      };
  const digest = createHash("sha256").update(`${kind}\0${recipientEmail}\0${url}`, "utf8").digest("hex");
  return {
    kind,
    recipientEmail: normalizeInvitationEmail(recipientEmail),
    ...content,
    deduplicationKey: `auth-email:${kind}:${digest}`,
  };
}
