import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/server/auth/auth";
import { AccessError } from "@/server/auth/session-authorization";
import { EvidenceFileError, loadEvidenceFile } from "@/server/services/evidence-files";

export async function GET(request: Request, context: { params: Promise<{ fileId: string }> }) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { fileId } = await context.params;
  if (!z.string().uuid().safeParse(fileId).success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const file = await loadEvidenceFile(session.user.id, fileId, randomUUID());
    const body = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer;
    return new Response(body, {
      headers: {
        "content-type": file.mediaType,
        "content-length": String(file.bytes.byteLength),
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    if (error instanceof EvidenceFileError) return NextResponse.json({ error: "not_found" }, { status: 404 });
    throw error;
  }
}
