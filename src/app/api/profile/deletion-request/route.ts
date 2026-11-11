import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { createDeletionRequestInput } from "@/contracts/data-rights";
import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { createOwnDeletionRequest, DataRightsError } from "@/server/services/data-rights";

const publicInput = createDeletionRequestInput.omit({ correlationId: true });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const body = publicInput.parse(await request.json());
    const result = await createOwnDeletionRequest(session.user.id, { ...body, correlationId: randomUUID() });
    return NextResponse.json({ ...result, createdAt: result.createdAt.toISOString() }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof DataRightsError) {
      const status = error.code === "profile_not_found" ? 404 : error.code === "pending_request_exists" ? 409 : 403;
      return NextResponse.json({ error: error.code }, { status });
    }
    throw error;
  }
}
