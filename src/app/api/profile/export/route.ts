import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { auth } from "@/server/auth/auth";
import { exportOwnProfile } from "@/server/services/export-profile";
import { ProfileSettingsError } from "@/server/services/profile-settings";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const result = await exportOwnProfile(session.user.id, randomUUID());
    return new Response(JSON.stringify(result, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": "attachment; filename=health-leaderboard-export.json",
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof ProfileSettingsError) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    throw error;
  }
}
