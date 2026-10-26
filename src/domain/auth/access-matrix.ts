import type { GroupRole } from "./authorization";

export type ProtectedResource =
  | "member_directory"
  | "peer_profile"
  | "private_profile"
  | "consent_history"
  | "scoring_profile"
  | "measurements"
  | "evidence_files"
  | "disputes"
  | "group_configuration"
  | "audit_events";

export type ResourceAction = "view" | "manage" | "approve";

type ResourceAccess = {
  membershipStatus: "active" | "removed" | null;
  roles: readonly GroupRole[];
  actorParticipantId?: string | null;
  targetParticipantId?: string | null;
};

export type ResourceDecision =
  | { allowed: true; basis: "self" | "group_member" | "role" }
  | { allowed: false; reason: "inactive_membership" | "ownership_required" | "missing_role" | "unsupported_action" };

const roleRules: Partial<Record<ProtectedResource, Partial<Record<ResourceAction, readonly GroupRole[]>>>> = {
  consent_history: { view: ["competition_admin"] },
  scoring_profile: {
    view: ["reviewer", "competition_admin"],
    manage: ["reviewer", "competition_admin"],
  },
  measurements: { view: ["reviewer"] },
  evidence_files: { view: ["reviewer"] },
  disputes: { view: ["reviewer", "competition_admin"], manage: ["reviewer", "competition_admin"] },
  group_configuration: {
    view: ["participant", "reviewer", "competition_admin", "product_owner"],
    manage: ["competition_admin", "product_owner"],
    approve: ["product_owner"],
  },
  audit_events: { view: ["competition_admin", "product_owner"] },
  member_directory: { manage: ["competition_admin"] },
};

const selfViewResources = new Set<ProtectedResource>([
  "private_profile", "consent_history", "scoring_profile", "measurements", "evidence_files", "disputes",
]);

export function authorizeResourceAccess(access: ResourceAccess, resource: ProtectedResource, action: ResourceAction): ResourceDecision {
  if (access.membershipStatus !== "active") return { allowed: false, reason: "inactive_membership" };

  if (action === "view" && (resource === "member_directory" || resource === "peer_profile")) {
    return { allowed: true, basis: "group_member" };
  }

  const sameParticipant = Boolean(
    access.actorParticipantId && access.targetParticipantId && access.actorParticipantId === access.targetParticipantId,
  );
  if (action === "view" && sameParticipant && selfViewResources.has(resource)) {
    return { allowed: true, basis: "self" };
  }

  const permitted = roleRules[resource]?.[action];
  if (permitted?.some((role) => access.roles.includes(role))) return { allowed: true, basis: "role" };

  if (action === "view" && selfViewResources.has(resource) && !permitted) {
    return { allowed: false, reason: "ownership_required" };
  }
  if (permitted) return { allowed: false, reason: "missing_role" };
  return { allowed: false, reason: "unsupported_action" };
}
