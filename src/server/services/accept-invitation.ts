import "server-only";

import { hashPassword } from "better-auth/crypto";
import { and, eq, isNull } from "drizzle-orm";

import { acceptInvitationInput, type AcceptInvitationInput } from "@/contracts/invitations";
import { evaluateInvitation, hashInvitationToken, normalizeInvitationEmail } from "@/domain/auth/invitations";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { account, user } from "@/server/db/auth-schema";
import { auditEvents, invitations, memberships, participants, roleGrants } from "@/server/db/schema";

export type InvitationAcceptanceFailure =
  | "invalid_invitation"
  | "accepted"
  | "revoked"
  | "expired"
  | "email_mismatch"
  | "account_exists";

export class InvitationAcceptanceError extends Error {
  constructor(readonly code: InvitationAcceptanceFailure) {
    super(code);
    this.name = "InvitationAcceptanceError";
  }
}

function isUniqueEmailError(error: unknown): boolean {
  const candidate = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const cause = candidate.cause ?? candidate;
  return cause.code === "23505" && cause.constraint === "user_email_unique";
}

export async function acceptInvitation(rawInput: AcceptInvitationInput, now = new Date()) {
  const input = acceptInvitationInput.parse(rawInput);
  const email = normalizeInvitationEmail(input.email);
  const tokenHash = hashInvitationToken(input.token);
  const [preflight] = await db.select().from(invitations).where(eq(invitations.tokenHash, tokenHash)).limit(1);
  if (!preflight) throw new InvitationAcceptanceError("invalid_invitation");
  const preflightDecision = evaluateInvitation({
    recipientEmail: preflight.recipientEmail,
    candidateEmail: email,
    expiresAt: preflight.expiresAt,
    acceptedAt: preflight.acceptedAt,
    revokedAt: preflight.revokedAt,
    now,
  });
  if (!preflightDecision.allowed) throw new InvitationAcceptanceError(preflightDecision.reason);
  const passwordHash = await hashPassword(input.password);

  try {
    const result = await db.transaction(async (tx) => {
      const [invitation] = await tx.select().from(invitations)
        .where(eq(invitations.tokenHash, tokenHash))
        .for("update")
        .limit(1);
      if (!invitation) throw new InvitationAcceptanceError("invalid_invitation");

      const decision = evaluateInvitation({
        recipientEmail: invitation.recipientEmail,
        candidateEmail: email,
        expiresAt: invitation.expiresAt,
        acceptedAt: invitation.acceptedAt,
        revokedAt: invitation.revokedAt,
        now,
      });
      if (!decision.allowed) throw new InvitationAcceptanceError(decision.reason);

      const [existingUser] = await tx.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
      if (existingUser) throw new InvitationAcceptanceError("account_exists");

      const [createdUser] = await tx.insert(user).values({
        name: input.alias,
        email,
        emailVerified: false,
      }).returning({ id: user.id });
      if (!createdUser) throw new Error("User insert returned no row");

      await tx.insert(account).values({
        accountId: createdUser.id,
        providerId: "credential",
        userId: createdUser.id,
        password: passwordHash,
      });
      await tx.insert(memberships).values({ groupId: invitation.groupId, userId: createdUser.id });
      const [participant] = await tx.insert(participants).values({
        groupId: invitation.groupId,
        userId: createdUser.id,
        alias: input.alias,
        timeZone: input.timeZone,
      }).returning({ id: participants.id });
      if (!participant) throw new Error("Participant insert returned no row");
      await tx.insert(roleGrants).values({
        groupId: invitation.groupId,
        userId: createdUser.id,
        role: "participant",
        grantedBy: invitation.issuedBy,
      });

      const [consumed] = await tx.update(invitations).set({ acceptedAt: now, acceptedBy: createdUser.id })
        .where(and(eq(invitations.id, invitation.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
        .returning({ id: invitations.id });
      if (!consumed) throw new InvitationAcceptanceError("accepted");

      await tx.insert(auditEvents).values({
        actorId: createdUser.id,
        action: "invitation.accepted",
        entityType: "invitation",
        entityId: invitation.id,
        revision: 2,
        reason: "invite_bound_account_provisioning",
        correlationId: input.correlationId,
        metadata: { groupId: invitation.groupId, participantId: participant.id },
      });

      return { userId: createdUser.id, participantId: participant.id, groupId: invitation.groupId };
    });

    let verificationEmailQueued = true;
    try {
      await auth.api.sendVerificationEmail({ body: { email, callbackURL: "/" } });
    } catch {
      // Provisioning is already committed. A resend can safely recover delivery,
      // so do not misreport a successful one-time acceptance as rolled back.
      verificationEmailQueued = false;
    }
    return { ...result, verificationRequired: true as const, verificationEmailQueued };
  } catch (error) {
    if (error instanceof InvitationAcceptanceError) throw error;
    if (isUniqueEmailError(error)) throw new InvitationAcceptanceError("account_exists");
    throw error;
  }
}
