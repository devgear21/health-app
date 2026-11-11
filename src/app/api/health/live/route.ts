import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ status: "live" }, { headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}
