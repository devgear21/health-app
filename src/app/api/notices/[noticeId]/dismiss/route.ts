import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/server/auth/auth";
import { isSameOrigin } from "@/server/security/request";
import { dismissOwnNotice } from "@/server/services/notices";

export async function POST(request: Request, context: { params: Promise<{ noticeId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { noticeId } = await context.params;
  if (!z.string().uuid().safeParse(noticeId).success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!(await dismissOwnNotice(session.user.id, noticeId))) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ id: noticeId, dismissed: true });
}
