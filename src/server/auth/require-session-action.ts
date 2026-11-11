import "server-only";

import type { GroupAction } from "@/domain/auth/authorization";
import { auth } from "@/server/auth/auth";
import { loadGroupAccess } from "@/server/auth/group-access";
import { authorizeSessionAction } from "@/server/auth/session-authorization";
import { db } from "@/server/db";
import { authorizationFailures } from "@/server/db/schema";

export async function requireSessionGroupAction(headers: Headers, groupId: string, action: GroupAction) {
  return authorizeSessionAction({
    getSessionUserId: async () => (await auth.api.getSession({ headers }))?.user.id ?? null,
    loadAccess: (userId, scopedGroupId) => loadGroupAccess(userId, scopedGroupId),
    onDenied: async (event) => { await db.insert(authorizationFailures).values(event); },
  }, groupId, action);
}
