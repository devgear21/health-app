import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isSameOrigin } from "@/server/security/request";
import { removeFromRoster, RosterError, rosterErrorStatus } from "@/server/services/season-roster";

/** Takes a participant off a season's roster, whatever their state. */
export async function DELETE(request: Request, context: { params: Promise<{ groupId: string; seasonId: string; participantId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { groupId, seasonId, participantId } = await context.params;
  if (![groupId, seasonId, participantId].every((id) => z.string().uuid().safeParse(id).success)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_members");
    return NextResponse.json(await removeFromRoster(userId, { groupId, seasonId, participantId, correlationId: randomUUID() }));
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof RosterError) return NextResponse.json({ error: error.code }, { status: rosterErrorStatus(error.code) });
    throw error;
  }
}
