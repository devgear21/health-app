import { NextResponse } from "next/server";
import { z } from "zod";

import { recordConsentInput } from "@/contracts/profile";
import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { ProfileSettingsError, recordOwnConsent } from "@/server/services/profile-settings";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const input = recordConsentInput.parse(await request.json());
    return NextResponse.json(await recordOwnConsent(session.user.id, input), { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof ProfileSettingsError) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    throw error;
  }
}
