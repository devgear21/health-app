import { NextResponse } from "next/server";

import { auth } from "@/server/auth/auth";
import { env } from "@/server/env";
import { connectWhoop, whoopDepsFromEnv } from "@/server/integrations/whoop/connection";
import { WhoopApiError } from "@/server/integrations/whoop/client";
import { verifyState, WhoopAuthError } from "@/server/integrations/whoop/oauth";

type WhoopConnectOutcome = "connected" | "denied" | "expired" | "in_use" | "failed";

/** WHOOP sends the member back here with a code. The outcome is shown on the Devices card of the "You" tab. */
export async function GET(request: Request) {
  const deps = whoopDepsFromEnv();
  if (!deps) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const back = (outcome: WhoopConnectOutcome) => NextResponse.redirect(new URL(`/profile/settings?whoop=${outcome}#devices-heading`, deps.config.redirectUri));
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.redirect(new URL("/sign-in", deps.config.redirectUri));

  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  if (!verifyState(params.get("state") ?? "", session.user.id, env.BETTER_AUTH_SECRET)) return back("expired");
  if (params.get("error") || !code) return back("denied");
  try {
    const result = await connectWhoop(session.user.id, code, deps);
    return back(result === "connected" ? "connected" : result === "account_in_use" ? "in_use" : "failed");
  } catch (error) {
    if (error instanceof WhoopAuthError || error instanceof WhoopApiError) return back("failed");
    throw error;
  }
}
