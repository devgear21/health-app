export const groupRoles = ["participant", "reviewer", "competition_admin", "product_owner"] as const;
export type GroupRole = (typeof groupRoles)[number];

export type GroupAction = "view_group" | "review_evidence" | "manage_disputes" | "manage_data_rights" | "manage_scoring_profiles" | "manage_configuration" | "manage_imports" | "export_review" | "run_calculation" | "manage_publication" | "manage_members" | "approve_policy";
export type AuthorizationDecision = { allowed: true } | { allowed: false; reason: "inactive_membership" | "missing_role" };

const permittedRoles: Record<GroupAction, readonly GroupRole[]> = {
  view_group: groupRoles,
  review_evidence: ["reviewer"],
  manage_disputes: ["reviewer", "competition_admin"],
  manage_data_rights: ["competition_admin", "product_owner"],
  manage_scoring_profiles: ["reviewer", "competition_admin"],
  manage_configuration: ["competition_admin", "product_owner"],
  manage_imports: ["competition_admin"],
  export_review: ["competition_admin", "product_owner"],
  run_calculation: ["competition_admin"],
  manage_publication: ["competition_admin"],
  manage_members: ["competition_admin"],
  approve_policy: ["product_owner"],
};

type GroupAccess = {
  membershipStatus: "active" | "removed" | null;
  roles: readonly GroupRole[];
  revokedRoles?: readonly GroupRole[];
};

export function authorizeGroupAction(access: GroupAccess, action: GroupAction): AuthorizationDecision {
  if (access.membershipStatus !== "active") return { allowed: false, reason: "inactive_membership" };
  const revoked = new Set(access.revokedRoles ?? []);
  const allowed = access.roles.some((role) => !revoked.has(role) && permittedRoles[action].includes(role));
  return allowed ? { allowed: true } : { allowed: false, reason: "missing_role" };
}
