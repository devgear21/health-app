import { NextResponse } from "next/server";
import { z } from "zod";

import { setMarkerSourceInput } from "@/contracts/devices";
import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { DeviceConnectionError, deviceConnectionErrorStatus, setOwnMarkerSource } from "@/server/services/device-connections";

/** Sets the signed-in participant's Marker Source: `{ marker, provider }`. Answers `{ baselineRestarts }`. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  try {
    return NextResponse.json(await setOwnMarkerSource(session.user.id, setMarkerSourceInput.parse(await request.json())));
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof DeviceConnectionError) return NextResponse.json({ error: error.code }, { status: deviceConnectionErrorStatus(error.code) });
    throw error;
  }
}
