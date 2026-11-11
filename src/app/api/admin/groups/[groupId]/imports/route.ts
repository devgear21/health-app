import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionGroupAction } from "@/server/auth/require-session-action";
import { AccessError } from "@/server/auth/session-authorization";
import { isSameOrigin } from "@/server/security/request";
import { importStructuredMeasurements, StructuredImportError } from "@/server/services/import-measurements";

const maximumBytes = 2 * 1024 * 1024;

export async function POST(request: Request, context: { params: Promise<{ groupId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    return NextResponse.json({ error: "invalid_request" }, { status: 415 });
  }
  const { groupId } = await context.params;
  if (!z.string().uuid().safeParse(groupId).success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { userId } = await requireSessionGroupAction(request.headers, groupId, "manage_imports");
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (file.size > maximumBytes) return NextResponse.json({ error: "file_too_large" }, { status: 413 });
    if (!new Set(["text/csv", "text/plain", "application/vnd.ms-excel", "application/octet-stream", ""]).has(file.type.toLowerCase())) {
      return NextResponse.json({ error: "unsupported_media_type" }, { status: 415 });
    }
    const content = await file.text();
    if (content.includes("\uFFFD")) return NextResponse.json({ error: "invalid_utf8" }, { status: 400 });
    const result = await importStructuredMeasurements(userId, { groupId, content, correlationId: randomUUID() });
    return NextResponse.json(result, { status: result.replay ? 200 : 201 });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.code }, { status: error.code === "unauthenticated" ? 401 : 403 });
    if (error instanceof StructuredImportError) return NextResponse.json({ error: error.code }, { status: 400 });
    throw error;
  }
}
