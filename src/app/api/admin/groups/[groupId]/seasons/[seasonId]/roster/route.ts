import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { addToRoster, RosterError, rosterErrorStatus } from "@/server/services/season-roster";

const bodySchema = z.object({ participantIds: z.union([z.array(z.string().uuid()).min(1).max(500), z.literal("everyone")]) });

/** Adds selected members, or `"everyone"` not yet on the roster, to a season's roster. */
export async function POST(request: Request, context: { params: Promise<{ groupId: string; seasonId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const { groupId, seasonId } = await context.params;
  if (![groupId, seasonId].every((id) => z.string().uuid().safeParse(id).success)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_members");
    const body = bodySchema.parse(await request.json());
    return NextResponse.json(await addToRoster(userId, { groupId, seasonId, participantIds: body.participantIds, correlationId: randomUUID() }));
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof RosterError) return NextResponse.json({ error: error.code }, { status: rosterErrorStatus(error.code) });
    throw error;
  }
}
