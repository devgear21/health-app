import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { MembershipRemovalError, removeMember } from "@/server/services/remove-member";

const requestInput = z.object({ reason: z.string().trim().min(1).max(500) });

export async function DELETE(request: Request, context: { params: Promise<{ groupId: string; userId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, userId: targetUserId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success || !z.string().uuid().safeParse(targetUserId).success) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  try {
    const { userId: actorId } = await requireSessionGroupAction(request.headers, groupId, "manage_members");
    const body = requestInput.parse(await request.json());
    const result = await removeMember(actorId, {
      groupId, userId: targetUserId, reason: body.reason, correlationId: randomUUID(),
    });
    return NextResponse.json({ membershipId: result.membershipId, removedAt: result.removedAt.toISOString() });
  } catch (error) {
    if (error instanceof AccessError) {
      return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    }
    if (error instanceof MembershipRemovalError && error.code === "self_removal") {
      return NextResponse.json({ error: "self_removal" }, { status: 400 });
    }
    if (error instanceof z.ZodError || error instanceof MembershipRemovalError) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    throw error;
  }
}
