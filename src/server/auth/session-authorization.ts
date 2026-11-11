import { authorizeGroupAction, type GroupAction, type GroupRole } from "@/domain/auth/authorization";

export class AccessError extends Error {
  constructor(readonly code: "unauthenticated" | "forbidden") {
    super(code);
    this.name = "AccessError";
  }
}

type SessionAuthorizationDependencies = {
  getSessionUserId: () => Promise<string | null>;
  loadAccess: (userId: string, groupId: string) => Promise<{
    membershipStatus: "active" | "removed" | null;
    roles: readonly GroupRole[];
  }>;
  onDenied?: (event: { userId: string | null; groupId: string; action: GroupAction; reason: "unauthenticated" | "inactive_membership" | "missing_role" }) => Promise<void>;
};

export async function authorizeSessionAction(
  dependencies: SessionAuthorizationDependencies,
  groupId: string,
  action: GroupAction,
): Promise<{ userId: string }> {
  const userId = await dependencies.getSessionUserId();
  if (!userId) {
    try { await dependencies.onDenied?.({ userId: null, groupId, action, reason: "unauthenticated" }); } catch { /* Authorization must fail closed even if telemetry is unavailable. */ }
    throw new AccessError("unauthenticated");
  }
  const decision = authorizeGroupAction(await dependencies.loadAccess(userId, groupId), action);
  if (!decision.allowed) {
    try { await dependencies.onDenied?.({ userId, groupId, action, reason: decision.reason }); } catch { /* Authorization must fail closed even if telemetry is unavailable. */ }
    throw new AccessError("forbidden");
  }
  return { userId };
}
