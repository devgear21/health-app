import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { freezeScoringConfig, SeasonLifecycleError } from "@/server/services/season-lifecycle";

const bodySchema = z.object({ effectiveFrom: z.string().datetime({ offset: true }), reason: z.string().trim().min(1).max(1000) });
export async function POST(request: Request, context: { params: Promise<{ groupId: string; configId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, configId } = await context.params;
  if (![groupId, configId].every((id) => z.string().uuid().safeParse(id).success)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_configuration");
    const body = bodySchema.parse(await request.json());
    const result = await freezeScoringConfig(userId, { groupId, configId, effectiveFrom: new Date(body.effectiveFrom), reason: body.reason, correlationId: randomUUID() });
    return NextResponse.json({ ...result, frozenAt: result.frozenAt.toISOString(), effectiveFrom: result.effectiveFrom.toISOString() });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof SeasonLifecycleError) return NextResponse.json({ error: error.code }, { status: error.code === "not_found" ? 404 : 409 });
    throw error;
  }
}
