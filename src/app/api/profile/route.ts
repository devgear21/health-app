import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { updateOwnProfileInput } from "@/contracts/profile";
import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { ProfileSettingsError, updateOwnProfile } from "@/server/services/profile-settings";

const publicInput = updateOwnProfileInput.omit({ correlationId: true });

export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const input = publicInput.parse(await request.json());
    const result = await updateOwnProfile(session.user.id, { ...input, correlationId: randomUUID() });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof ProfileSettingsError) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    throw error;
  }
}
