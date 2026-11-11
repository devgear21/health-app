import { createHash, randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { acceptInvitationInput } from "@/contracts/invitations";
import { consumeRateLimit, rateLimitKey } from "@/server/security/rate-limit";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { acceptInvitation, InvitationAcceptanceError } from "@/server/services/accept-invitation";

const publicInput = acceptInvitationInput.omit({ correlationId: true });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const parsed = publicInput.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const clientAddress = request.headers.get("x-real-ip") ?? "unavailable";
  const tokenFingerprint = createHash("sha256").update(parsed.data.token, "utf8").digest("hex");
  const rate = await consumeRateLimit({
    key: rateLimitKey("invite-accept", clientAddress, tokenFingerprint),
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (!rate.allowed) {
    return NextResponse.json({ error: "rate_limited" }, {
      status: 429,
      headers: { "Retry-After": String(rate.retryAfterSeconds) },
    });
  }

  try {
    const result = await acceptInvitation({ ...parsed.data, correlationId: randomUUID() });
    return NextResponse.json({
      verificationRequired: result.verificationRequired,
      verificationEmailQueued: result.verificationEmailQueued,
    }, { status: 201 });
  } catch (error) {
    if (error instanceof InvitationAcceptanceError || error instanceof z.ZodError) {
      return NextResponse.json({ error: "invalid_invitation" }, { status: 400 });
    }
    throw error;
  }
}
