"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { NoticeReply, ReplyNotice } from "@/domain/notices/reply-notices";

/** Notices waiting on the participant's answer (roster invitations, incoming friend requests), each with Accept and Decline. Sits with the expiry notices. */
export function ReplyNotices({ notices }: { notices: ReplyNotice[] }) {
  const router = useRouter();
  const [answered, setAnswered] = useState<string[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const open = notices.filter((notice) => !answered.includes(notice.id));
  if (!open.length) return null;

  async function answer(id: string, reply: NoticeReply) {
    setPending(id);
    const response = await fetch(reply.href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(reply.body) }).catch(() => null);
    setPending(null);
    setFailed(!response?.ok);
    if (!response?.ok) return;
    setAnswered((ids) => [...ids, id]);
    router.refresh();
  }

  return <section className="expiry-notices" aria-label="Waiting on your answer">
    {open.map((notice) => <div className={`home-note expiry-notice reply-notice is-${notice.kind}`} key={notice.id}>
      <span>{notice.simulation && <strong>Simulation: </strong>}{notice.text}</span>
      <span className="reply-notice-actions">
        <button type="button" className="button primary" disabled={pending === notice.id} onClick={() => answer(notice.id, notice.accept)}>Accept</button>
        <button type="button" className="button ghost" disabled={pending === notice.id} onClick={() => answer(notice.id, notice.decline)}>Decline</button>
      </span>
    </div>)}
    {failed && <p className="meta" role="alert">That answer could not be sent. Try again.</p>}
  </section>;
}
