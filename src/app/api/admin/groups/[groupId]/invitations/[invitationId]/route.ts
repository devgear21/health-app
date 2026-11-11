import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { InvitationManagementError, revokeInvitation } from "@/server/services/manage-invitations";

const requestInput = z.object({ reason: z.string().trim().min(1).max(500) });

export async function DELETE(request: Request, context: { params: Promise<{ groupId: string; invitationId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, invitationId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success || !z.string().uuid().safeParse(invitationId).success) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_members");
    const body = requestInput.parse(await request.json());
    const result = await revokeInvitation(userId, {
      groupId, invitationId, reason: body.reason, correlationId: randomUUID(),
    });
    return NextResponse.json({ invitationId: result.id, revokedAt: result.revokedAt.toISOString() });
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
