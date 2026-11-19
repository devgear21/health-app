"use client";

import { useEffect } from "react";

import { authClient } from "@/lib/auth-client";

/**
 * Asks the auth API for the session once per app open. Server-rendered pages read the session too,
 * but they can't set cookies, so this request is what carries the renewed 30-day cookie back to the
 * browser. Without it, friends would be signed out 30 days after signing in however often they use the app.
 */
export function SessionKeepAlive() {
  useEffect(() => { void authClient.getSession().catch(() => {}); }, []);
  return null;
}
