import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/server/db";
import { memberships, roleGrants } from "@/server/db/schema";

export type AdminSection = { href: string; label: string };

/** Admin and reviewer screens and the roles each one accepts, matching the checks on the pages themselves. */
const adminSections = [
  { href: "/admin/members", label: "Members & invitations", roles: ["competition_admin"] },
  { href: "/admin/seasons", label: "Seasons", roles: ["competition_admin", "product_owner"] },
  { href: "/review/evidence", label: "Review readings", roles: ["reviewer"] },
  { href: "/admin/disputes", label: "Disputes", roles: ["reviewer", "competition_admin"] },
  { href: "/admin/imports", label: "Imports", roles: ["competition_admin"] },
  { href: "/admin/operations", label: "Operations", roles: ["competition_admin"] },
  { href: "/admin/data-rights", label: "Data rights", roles: ["competition_admin", "product_owner"] },
] as const;

/** The sections a set of role names may open, in menu order. */
export function adminSectionsForRoles(roles: ReadonlySet<string>): AdminSection[] {
  return adminSections.filter((section) => section.roles.some((role) => roles.has(role))).map(({ href, label }) => ({ href, label }));
}

/** The sections a signed-in user may open in their active group's admin area. Empty when they hold no admin role. */
export async function adminSectionsForUser(userId: string): Promise<AdminSection[]> {
  const [membership] = await db.select({ groupId: memberships.groupId }).from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.status, "active"))).limit(1);
  if (!membership) return [];
  const grants = await db.select({ role: roleGrants.role }).from(roleGrants)
    .where(and(eq(roleGrants.groupId, membership.groupId), eq(roleGrants.userId, userId), isNull(roleGrants.revokedAt)));
  return adminSectionsForRoles(new Set(grants.map((grant) => grant.role)));
}
