import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { resolveDeletionRequestInput } from "@/contracts/data-rights";
import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { DataRightsError, resolveDeletionRequest } from "@/server/services/data-rights";

const publicInput = resolveDeletionRequestInput.omit({ groupId: true, requestId: true, correlationId: true });

export async function POST(request: Request, context: { params: Promise<{ groupId: string; requestId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, requestId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success || !z.string().uuid().safeParse(requestId).success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_data_rights");
    const body = publicInput.parse(await request.json());
    const result = await resolveDeletionRequest(userId, { groupId, requestId, ...body, correlationId: randomUUID() });
    return NextResponse.json({ ...result, resolvedAt: result.resolvedAt.toISOString() });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof DataRightsError) return NextResponse.json({ error: error.code }, { status: error.code === "not_found" ? 404 : 409 });
    throw error;
  }
}
