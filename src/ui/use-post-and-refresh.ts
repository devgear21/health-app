"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * POSTs a JSON body, then refreshes the page's server data when it succeeds. Resolves to the response, or null when the
 * request could not be sent, so callers can show their own failure message.
 */
export function usePostAndRefresh() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function post(href: string, body: unknown): Promise<Response | null> {
    setPending(true);
    const response = await fetch(href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setPending(false);
    if (response?.ok) router.refresh();
    return response;
  }

  return { post, pending };
}
