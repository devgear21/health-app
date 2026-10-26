import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { submitMeasurementInput } from "@/contracts/measurements";
import { auth } from "@/server/auth/auth";
import { isJsonRequest, isSameOrigin } from "@/server/security/request";
import { MeasurementSubmissionError, submitOwnMeasurement } from "@/server/services/submit-measurement";

const publicInput = submitMeasurementInput.omit({ correlationId: true });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isJsonRequest(request)) return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const input = publicInput.parse(await request.json());
    const result = await submitOwnMeasurement(session.user.id, { ...input, correlationId: randomUUID() });
    return NextResponse.json(result, { status: result.replay ? 200 : 201 });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof RangeError) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    if (error instanceof MeasurementSubmissionError) {
      if (error.code === "inactive_membership" || error.code === "profile_not_found") {
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      }
      if (error.code === "consent_required") return NextResponse.json({ error: error.code }, { status: 409 });
      return NextResponse.json({ error: error.code }, { status: 400 });
    }
    throw error;
  }
}
