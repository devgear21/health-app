import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { auth } from "@/server/auth/auth";
import { env } from "@/server/env";
import { isSameOrigin } from "@/server/security/request";
import { EvidenceFileError, storeOwnEvidenceFile } from "@/server/services/evidence-files";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  }
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > env.UPLOAD_MAX_BYTES + 1024 * 1024) return NextResponse.json({ error: "file_too_large" }, { status: 413 });
  try {
    const form = await request.formData();
    const file = form.get("file");
    const measurementId = form.get("measurementId");
    if (!(file instanceof File) || (measurementId !== null && typeof measurementId !== "string")) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    const result = await storeOwnEvidenceFile(session.user.id, {
      file,
      measurementId: measurementId || undefined,
      correlationId: randomUUID(),
    });
    return NextResponse.json({ ...result, createdAt: result.createdAt.toISOString() }, { status: 201 });
  } catch (error) {
    if (error instanceof EvidenceFileError) {
      if (error.code === "file_too_large") return NextResponse.json({ error: error.code }, { status: 413 });
      if (error.code === "profile_not_found" || error.code === "inactive_membership") return NextResponse.json({ error: "forbidden" }, { status: 403 });
      if (error.code === "consent_required") return NextResponse.json({ error: error.code }, { status: 409 });
      return NextResponse.json({ error: error.code }, { status: 400 });
    }
    if (error instanceof TypeError) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    throw error;
  }
}
