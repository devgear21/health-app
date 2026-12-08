import { NextResponse } from "next/server";

import { auth } from "@/server/auth/auth";
import { activeMemberScope } from "@/server/db/active-member";
import { env } from "@/server/env";
import { whoopDepsFromEnv } from "@/server/integrations/whoop/connection";
import { authorizeUrl, signState } from "@/server/integrations/whoop/oauth";

/**
 * Sends the signed-in member to WHOOP to approve access. The `state` is signed and bound to this user, so the callback
 * accepts only the round trip this user started.
 */
export async function GET(request: Request) {
  const deps = whoopDepsFromEnv();
  if (!deps) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.redirect(new URL("/sign-in", deps.config.redirectUri));
  if (!await activeMemberScope(session.user.id)) return NextResponse.json({ error: "not_a_member" }, { status: 403 });
  return NextResponse.redirect(authorizeUrl(deps.config, signState(session.user.id, env.BETTER_AUTH_SECRET)));
}
