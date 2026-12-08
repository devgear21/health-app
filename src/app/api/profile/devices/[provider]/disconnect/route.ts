import { NextResponse } from "next/server";

import { providerInput } from "@/contracts/devices";
import { auth } from "@/server/auth/auth";
import { isSameOrigin } from "@/server/security/request";
import { DeviceConnectionError, deviceConnectionErrorStatus, disconnectOwnDevice } from "@/server/services/device-connections";

/** Disconnects the signed-in participant from a provider. Measurements already received are kept. */
export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const provider = providerInput.safeParse((await context.params).provider);
  if (!provider.success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    await disconnectOwnDevice(session.user.id, provider.data);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof DeviceConnectionError) return NextResponse.json({ error: error.code }, { status: deviceConnectionErrorStatus(error.code) });
    throw error;
  }
}
