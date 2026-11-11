import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createScoringConfigInput } from "@/contracts/seasons";
import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { createScoringConfig, SeasonLifecycleError } from "@/server/services/season-lifecycle";

const bodySchema = createScoringConfigInput.omit({ groupId: true, correlationId: true });
export async function POST(request: Request, context: { params: Promise<{ groupId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_configuration");
    const result = await createScoringConfig(userId, { groupId, ...bodySchema.parse(await request.json()), correlationId: randomUUID() });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request", issues: error.issues }, { status: 400 });
    if (error instanceof SeasonLifecycleError) return NextResponse.json({ error: error.code }, { status: 409 });
    throw error;
  }
}
