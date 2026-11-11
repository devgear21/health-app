import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import type { GroupRole } from "@/domain/auth/authorization";
import { authorizeGroupAction, type GroupAction } from "@/domain/auth/authorization";
import { AccessError } from "./session-authorization";
import { db } from "@/server/db";
import { memberships, roleGrants } from "@/server/db/schema";

export async function loadGroupAccess(userId: string, groupId: string) {
  const [membership] = await db.select({ status: memberships.status }).from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.groupId, groupId))).limit(1);
  const grants = await db.select({ role: roleGrants.role }).from(roleGrants)
    .where(and(
      eq(roleGrants.userId, userId),
      eq(roleGrants.groupId, groupId),
      isNull(roleGrants.revokedAt),
    ));
  const membershipStatus: "active" | "removed" | null =
    membership?.status === "active" || membership?.status === "removed" ? membership.status : null;
  return {
    membershipStatus,
    roles: grants.map(({ role }) => role as GroupRole),
  };
}

export async function requireActorGroupAction(userId: string, groupId: string, action: GroupAction): Promise<void> {
  const decision = authorizeGroupAction(await loadGroupAccess(userId, groupId), action);
  if (!decision.allowed) throw new AccessError("forbidden");
}
