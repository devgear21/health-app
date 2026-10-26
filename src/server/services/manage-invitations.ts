import "server-only";

import { randomBytes } from "node:crypto";

import { and, eq } from "drizzle-orm";

import {
  issueInvitationInput,
  revokeInvitationInput,
  type IssueInvitationInput,
  type RevokeInvitationInput,
} from "@/contracts/invitations";
import { hashInvitationToken, normalizeInvitationEmail } from "@/domain/auth/invitations";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { auditEvents, invitations } from "@/server/db/schema";

export class InvitationManagementError extends Error {
  constructor(readonly code: "invalid_expiry" | "not_found" | "already_accepted" | "already_revoked") {
    super(code);
    this.name = "InvitationManagementError";
  }
}

export async function issueInvitation(actorId: string, rawInput: IssueInvitationInput, now = new Date()) {
  const input = issueInvitationInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_members");
  if (input.expiresAt.getTime() <= now.getTime() || input.expiresAt.getTime() > now.getTime() + 30 * 24 * 60 * 60 * 1000) {
    throw new InvitationManagementError("invalid_expiry");
  }
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashInvitationToken(token);
  const recipientEmail = normalizeInvitationEmail(input.recipientEmail);

  const invitation = await db.transaction(async (tx) => {
    const [created] = await tx.insert(invitations).values({
      groupId: input.groupId,
      recipientEmail,
      tokenHash,
      expiresAt: input.expiresAt,
      issuedBy: actorId,
    }).returning({ id: invitations.id });
    if (!created) throw new Error("Invitation insert returned no row");
    await tx.insert(auditEvents).values({
      actorId,
      action: "invitation.issued",
      entityType: "invitation",
      entityId: created.id,
      revision: 1,
      reason: "invitation_only_membership",
      correlationId: input.correlationId,
      metadata: { groupId: input.groupId, expiresAt: input.expiresAt.toISOString() },
    });
    return created;
  });
  return { ...invitation, token, recipientEmail, expiresAt: input.expiresAt };
}

export async function revokeInvitation(actorId: string, rawInput: RevokeInvitationInput, now = new Date()) {
  const input = revokeInvitationInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_members");
  return db.transaction(async (tx) => {
    const [invitation] = await tx.select().from(invitations).where(and(
      eq(invitations.id, input.invitationId),
      eq(invitations.groupId, input.groupId),
    )).for("update").limit(1);
    if (!invitation) throw new InvitationManagementError("not_found");
    if (invitation.acceptedAt) throw new InvitationManagementError("already_accepted");
    if (invitation.revokedAt) throw new InvitationManagementError("already_revoked");

    await tx.update(invitations).set({ revokedAt: now, revokedBy: actorId }).where(eq(invitations.id, invitation.id));
    await tx.insert(auditEvents).values({
      actorId,
      action: "invitation.revoked",
      entityType: "invitation",
      entityId: invitation.id,
      revision: 2,
      reason: input.reason,
      correlationId: input.correlationId,
      metadata: { groupId: input.groupId },
    });
    return { id: invitation.id, revokedAt: now };
  });
}
