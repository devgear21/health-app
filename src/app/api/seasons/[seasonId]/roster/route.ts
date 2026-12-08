import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { replyToRoster, RosterError, rosterErrorStatus } from "@/server/services/season-roster";

const bodySchema = z.object({ action: z.enum(["accept", "decline", "leave"]) });

/** The signed-in participant's own reply to their roster place: `{ action: "accept" | "decline" | "leave" }`. */
export async function POST(request: Request, context: { params: Promise<{ seasonId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { seasonId } = await context.params;
  if (!z.string().uuid().safeParse(seasonId).success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const body = bodySchema.parse(await request.json());
    return NextResponse.json(await replyToRoster(session.user.id, { seasonId, action: body.action, correlationId: randomUUID() }));
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof RosterError) return NextResponse.json({ error: error.code }, { status: rosterErrorStatus(error.code) });
    throw error;
  }
}
