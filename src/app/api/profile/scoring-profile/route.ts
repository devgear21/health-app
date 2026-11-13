import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { declareOwnScoringProfile, declareOwnScoringProfileInput, ScoringProfileError } from "@/server/services/scoring-profiles";

const publicInput = declareOwnScoringProfileInput.omit({ correlationId: true });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const input = publicInput.parse(await request.json());
    return NextResponse.json(await declareOwnScoringProfile(session.user.id, { ...input, correlationId: randomUUID() }), { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (error instanceof ScoringProfileError) {
      const status = error.code === "locked_during_season" ? 409 : error.code === "invalid_date_of_birth" ? 400 : 403;
      return NextResponse.json({ error: error.code }, { status });
    }
    throw error;
  }
}
