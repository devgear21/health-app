import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { createDisputeInput } from "@/contracts/disputes";
import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { createOwnDispute, DisputeError } from "@/server/services/disputes";

const publicInput = createDisputeInput.omit({ correlationId: true });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const body = publicInput.parse(await request.json());
    const result = await createOwnDispute(session.user.id, { ...body, correlationId: randomUUID() });
    return NextResponse.json({ ...result, createdAt: result.createdAt.toISOString() }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof DisputeError) {
      if (error.code === "profile_not_found" || error.code === "inactive_membership") return NextResponse.json({ error: "forbidden" }, { status: 403 });
      return NextResponse.json({ error: error.code }, { status: 400 });
    }
    throw error;
  }
}
