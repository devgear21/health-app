import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { env } from "@/server/env";
import { enqueueAuthEmail } from "@/server/notifications/enqueue-auth-email";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { InvitationManagementError, issueInvitation } from "@/server/services/manage-invitations";

const requestInput = z.object({
  recipientEmail: z.string().trim().email().max(320),
  expiresAt: z.coerce.date(),
});

export async function POST(request: Request, context: { params: Promise<{ groupId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId } = await context.params;
  const parsedGroupId = z.string().uuid().safeParse(groupId);
  if (!parsedGroupId.success) return NextResponse.json({ error: "not_found" }, { status: 404 });

  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_members");
    const body = requestInput.parse(await request.json());
    const invitation = await issueInvitation(userId, {
      groupId,
      recipientEmail: body.recipientEmail,
      expiresAt: body.expiresAt,
      correlationId: randomUUID(),
    });
    const url = new URL("/invitations/accept", env.BETTER_AUTH_URL);
    url.hash = new URLSearchParams({ token: invitation.token }).toString();
    let emailQueued = true;
    try {
      await enqueueAuthEmail("invitation", invitation.recipientEmail, url.toString());
    } catch {
      emailQueued = false;
    }
    return NextResponse.json({
      invitationId: invitation.id,
      recipientEmail: invitation.recipientEmail,
      expiresAt: invitation.expiresAt.toISOString(),
      emailQueued,
    }, { status: 201 });
  } catch (error) {
    if (error instanceof AccessError) {
      return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    }
    if (error instanceof z.ZodError || error instanceof InvitationManagementError) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    throw error;
  }
}
