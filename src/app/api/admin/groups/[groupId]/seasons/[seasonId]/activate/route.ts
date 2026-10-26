import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { activateSeason, SeasonLifecycleError } from "@/server/services/season-lifecycle";

const bodySchema = z.object({ reason: z.string().trim().min(1).max(1000) });
export async function POST(request: Request, context: { params: Promise<{ groupId: string; seasonId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, seasonId } = await context.params;
  if (![groupId, seasonId].every((id) => z.string().uuid().safeParse(id).success)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_configuration");
    const result = await activateSeason(userId, { groupId, seasonId, ...bodySchema.parse(await request.json()), correlationId: randomUUID() });
    return NextResponse.json({ ...result, activatedAt: result.activatedAt.toISOString() });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof SeasonLifecycleError) return NextResponse.json({ error: error.code }, { status: error.code === "not_found" ? 404 : 409 });
    throw error;
  }
}
