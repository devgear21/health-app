import { NextResponse } from "next/server";

import { checkReadiness } from "@/server/deployment/readiness";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await checkReadiness();
  return NextResponse.json({ status: result.ready ? "ready" : "not_ready", checks: result.checks }, {
    status: result.ready ? 200 : 503,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
