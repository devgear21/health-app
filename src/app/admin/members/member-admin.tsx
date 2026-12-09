"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { formatDateTime } from "@/domain/dates";
import { authClient } from "@/lib/auth-client";
import { Avatar } from "@/ui/avatar";

type InvitationRow = { id: string; email: string; expiresAt: string; status: string };
type MemberRow = { userId: string; alias: string; status: string };

export function MemberAdmin(props: {
  groupId: string;
  groupName: string;
  currentUserId: string;
  initialInvitations: InvitationRow[];
  initialMembers: MemberRow[];
}) {
  const [invitations, setInvitations] = useState(props.initialInvitations);
  const [members, setMembers] = useState(props.initialMembers);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const response = await fetch(`/api/admin/groups/${props.groupId}/invitations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        recipientEmail: data.get("email"),
        expiresAt: new Date(String(data.get("expiresAt") ?? "")).toISOString(),
      }),
    });
    setPending(false);
    if (!response.ok) {
      setMessage(response.status === 401 ? "Your session expired. Sign in again." : "The invitation could not be issued.");
      return;
    }
    const result = await response.json() as { invitationId: string; recipientEmail: string; expiresAt: string; emailQueued: boolean };
    setInvitations((current) => [{ id: result.invitationId, email: result.recipientEmail, expiresAt: result.expiresAt, status: "active" }, ...current]);
    setMessage(result.emailQueued ? "Invitation queued for delivery." : "Invitation created, but email delivery is delayed.");
    form.reset();
  }

  async function revoke(invitationId: string) {
    const reason = window.prompt("Reason for revoking this invitation?");
    if (!reason) return;
    const response = await fetch(`/api/admin/groups/${props.groupId}/invitations/${invitationId}`, {
      method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason }),
    });
    if (!response.ok) { setMessage("The invitation could not be revoked."); return; }
    setInvitations((current) => current.map((row) => row.id === invitationId ? { ...row, status: "revoked" } : row));
    setMessage("Invitation revoked.");
  }

  async function remove(userId: string, alias: string) {
    const reason = window.prompt(`Reason for removing ${alias}?`);
    if (!reason) return;
    const response = await fetch(`/api/admin/groups/${props.groupId}/members/${userId}`, {
      method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason }),
    });
    if (!response.ok) {
      const { error } = await response.json().catch(() => ({ error: "" })) as { error?: string };
      setMessage(error === "self_removal" ? "You can't remove yourself. Another admin has to do it." : "The member could not be removed.");
      return;
    }
    setMembers((current) => current.map((row) => row.userId === userId ? { ...row, status: "removed" } : row));
    setMessage(`${alias} was removed and their sessions were revoked.`);
  }

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div><h1>Members & invitations</h1><p className="meta">{props.groupName}</p></div>
        <button className="button ghost" onClick={() => authClient.signOut({ fetchOptions: { onSuccess: () => { router.push("/sign-in"); router.refresh(); } } })}>Sign out</button>
      </header>
      <p className="notice" aria-live="polite">{message || "Changes are applied immediately and recorded in the audit trail."}</p>
      <div className="admin-grid">
        <section className="panel" aria-labelledby="invite-heading">
          <div className="section-heading"><div><h2 id="invite-heading">Invitations</h2><p className="meta">Access</p></div><span className="count">{invitations.length}</span></div>
          <form className="inline-form" onSubmit={issue}>
            <label>Email<input name="email" type="email" required /></label>
            <label>Expires<input name="expiresAt" type="datetime-local" required /></label>
            <button className="button primary" disabled={pending} type="submit">{pending ? "Issuing…" : "Issue invite"}</button>
          </form>
          <div className="table-wrap"><table><thead><tr><th>Recipient</th><th>Expires</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>
            {invitations.map((row) => <tr key={row.id}><td>{row.email}</td><td>{formatDateTime(row.expiresAt)}</td><td><span className={`status ${row.status}`}>{row.status}</span></td><td>{row.status === "active" && <button className="text-button danger" onClick={() => revoke(row.id)} type="button">Revoke</button>}</td></tr>)}
            {invitations.length === 0 && <tr><td colSpan={4} className="empty">No invitations yet.</td></tr>}
          </tbody></table></div>
        </section>
        <section className="panel" aria-labelledby="member-heading">
          <div className="section-heading"><div><h2 id="member-heading">Members</h2><p className="meta">Current group</p></div><span className="count">{members.length}</span></div>
          <div className="member-list">
            {members.map((row) => <article className="member-row" key={row.userId}><Avatar participantId={row.userId} alias={row.alias} hasPhoto={false} size={36} me={row.userId === props.currentUserId} /><div className="member-copy"><strong>{row.alias}</strong><span className={`status ${row.status}`}>{row.status}</span></div>{row.status === "active" && row.userId !== props.currentUserId && <button className="text-button danger" onClick={() => remove(row.userId, row.alias)} type="button">Remove</button>}</article>)}
            {members.length === 0 && <p className="empty">No linked members yet.</p>}
          </div>
        </section>
      </div>
    </main>
  );
}
