import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { respondToDisputeInput } from "@/contracts/disputes";
import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { DisputeError, respondToDispute } from "@/server/services/disputes";

const publicInput = respondToDisputeInput.omit({ groupId: true, disputeId: true, correlationId: true });

export async function POST(request: Request, context: { params: Promise<{ groupId: string; disputeId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, disputeId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success || !z.string().uuid().safeParse(disputeId).success) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_disputes");
    const body = publicInput.parse(await request.json());
    const result = await respondToDispute(userId, { groupId, disputeId, ...body, correlationId: randomUUID() });
    return NextResponse.json({ ...result, resolvedAt: result.resolvedAt?.toISOString() ?? null });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof DisputeError) return NextResponse.json({ error: error.code }, { status: error.code === "not_found" ? 404 : 409 });
    throw error;
  }
}
