import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { friendAction, FriendError, friendErrorStatus } from "@/server/services/friends";

const bodySchema = z.object({ action: z.enum(["send", "cancel", "accept", "decline", "unfriend"]) });

/**
 * The signed-in participant's friend action towards another participant:
 * `{ action: "send" | "cancel" | "accept" | "decline" | "unfriend" }`. Answers `{ participantId, relation }`.
 */
export async function POST(request: Request, context: { params: Promise<{ participantId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { participantId } = await context.params;
  if (!z.string().uuid().safeParse(participantId).success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const body = bodySchema.parse(await request.json());
    return NextResponse.json(await friendAction(session.user.id, { participantId, action: body.action, correlationId: randomUUID() }));
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof FriendError) {
      // Another competition's participant is indistinguishable from one that does not exist.
      const status = friendErrorStatus(error.code);
      return NextResponse.json({ error: status === 404 ? "not_found" : error.code }, { status });
    }
    throw error;
  }
}
