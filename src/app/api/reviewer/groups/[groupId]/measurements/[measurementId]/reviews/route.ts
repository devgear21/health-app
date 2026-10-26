import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { recordEvidenceReviewInput } from "@/contracts/evidence-reviews";
import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { EvidenceReviewError, recordEvidenceReview } from "@/server/services/review-evidence";

const publicInput = recordEvidenceReviewInput.omit({ groupId: true, measurementId: true, correlationId: true });

export async function POST(request: Request, context: { params: Promise<{ groupId: string; measurementId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, measurementId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success || !z.string().uuid().safeParse(measurementId).success) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "review_evidence");
    const body = publicInput.parse(await request.json());
    const result = await recordEvidenceReview(userId, { groupId, measurementId, ...body, correlationId: randomUUID() });
    return NextResponse.json({ ...result, createdAt: result.createdAt.toISOString() }, { status: 201 });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof EvidenceReviewError) {
      return NextResponse.json({ error: error.code }, { status: error.code === "measurement_not_found" ? 404 : 409 });
    }
    throw error;
  }
}
