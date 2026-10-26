import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { exportSeasonReview, ReviewExportError } from "@/server/services/export-season-review";

export async function GET(request: Request, context: { params: Promise<{ groupId: string; seasonId: string }> }) {
  const { groupId, seasonId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success || !z.string().uuid().safeParse(seasonId).success) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "export_review");
    const result = await exportSeasonReview(userId, { groupId, seasonId, correlationId: randomUUID() });
    const response = NextResponse.json(result);
    response.headers.set("content-disposition", `attachment; filename="season-review-${seasonId}.json"`);
    response.headers.set("cache-control", "private, no-store");
    response.headers.set("x-content-type-options", "nosniff");
    return response;
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof ReviewExportError) return NextResponse.json({ error: error.code }, { status: 404 });
    throw error;
  }
}
