import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { DECLARABLE_AGE_BANDS } from "@/domain/profiles/scoring-attributes";
import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { createScoringProfile, ScoringProfileError } from "@/server/services/scoring-profiles";

const input = z.object({
  ageBand: z.enum(DECLARABLE_AGE_BANDS),
  referenceCategory: z.enum(["Male", "Female"]),
  verifiedHeightCm: z.string(),
  correctionOfId: z.string().uuid().optional(),
  reason: z.string().trim().min(1).max(500),
});

export async function POST(request: Request, context: { params: Promise<{ groupId: string; participantId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, participantId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success || !z.string().uuid().safeParse(participantId).success) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_scoring_profiles");
    const body = input.parse(await request.json());
    const result = await createScoringProfile(userId, {
      groupId, participantId, ...body, correlationId: randomUUID(),
    });
    return NextResponse.json({ id: result.id, version: result.version, effectiveFrom: result.effectiveFrom.toISOString() }, { status: 201 });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof z.ZodError || error instanceof ScoringProfileError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    throw error;
  }
}
