import { describe, expect, it } from "vitest";

import { authorizeResourceAccess, type ProtectedResource, type ResourceAction } from "@/domain/auth/access-matrix";
import type { GroupRole } from "@/domain/auth/authorization";

const ownId = "participant-own";
const peerId = "participant-peer";

function decide(roles: readonly GroupRole[], resource: ProtectedResource, action: ResourceAction, targetParticipantId: string | null = peerId) {
  return authorizeResourceAccess({
    membershipStatus: "active",
    roles,
    actorParticipantId: ownId,
    targetParticipantId,
  }, resource, action);
}

describe("least-privilege access matrix", () => {
  it("denies every resource after membership removal, regardless of role", () => {
    expect(authorizeResourceAccess({
      membershipStatus: "removed",
      roles: ["competition_admin", "product_owner"],
      actorParticipantId: ownId,
      targetParticipantId: ownId,
    }, "private_profile", "view")).toEqual({ allowed: false, reason: "inactive_membership" });
  });

  it.each([
    ["private_profile", "view"],
    ["consent_history", "view"],
    ["scoring_profile", "view"],
    ["measurements", "view"],
    ["evidence_files", "view"],
  ] as const)("allows a participant to %s their own %s", (resource, action) => {
    expect(decide(["participant"], resource, action, ownId)).toEqual({ allowed: true, basis: "self" });
  });

  it("limits ordinary peers to directory and projected peer-profile data", () => {
    expect(decide(["participant"], "member_directory", "view")).toEqual({ allowed: true, basis: "group_member" });
    expect(decide(["participant"], "peer_profile", "view")).toEqual({ allowed: true, basis: "group_member" });
    for (const resource of ["private_profile", "consent_history", "scoring_profile", "measurements", "evidence_files"] as const) {
      expect(decide(["participant"], resource, "view")).toEqual({
        allowed: false,
        reason: resource === "private_profile" ? "ownership_required" : "missing_role",
      });
    }
  });

  it("gives reviewers health-evidence access without member, consent, config, or audit administration", () => {
    for (const resource of ["scoring_profile", "measurements", "evidence_files"] as const) {
      expect(decide(["reviewer"], resource, "view")).toEqual({ allowed: true, basis: "role" });
    }
    expect(decide(["reviewer"], "scoring_profile", "manage")).toEqual({ allowed: true, basis: "role" });
    expect(decide(["reviewer"], "consent_history", "view")).toEqual({ allowed: false, reason: "missing_role" });
    expect(decide(["reviewer"], "member_directory", "manage", null)).toEqual({ allowed: false, reason: "missing_role" });
    expect(decide(["reviewer"], "audit_events", "view", null)).toEqual({ allowed: false, reason: "missing_role" });
  });

  it("keeps competition administration distinct from evidence review", () => {
    expect(decide(["competition_admin"], "member_directory", "manage", null)).toEqual({ allowed: true, basis: "role" });
    expect(decide(["competition_admin"], "consent_history", "view")).toEqual({ allowed: true, basis: "role" });
    expect(decide(["competition_admin"], "scoring_profile", "manage")).toEqual({ allowed: true, basis: "role" });
    expect(decide(["competition_admin"], "measurements", "view")).toEqual({ allowed: false, reason: "missing_role" });
    expect(decide(["competition_admin"], "evidence_files", "view")).toEqual({ allowed: false, reason: "missing_role" });
  });

  it("limits product owners to policy configuration and audit review", () => {
    expect(decide(["product_owner"], "group_configuration", "approve", null)).toEqual({ allowed: true, basis: "role" });
    expect(decide(["product_owner"], "audit_events", "view", null)).toEqual({ allowed: true, basis: "role" });
    expect(decide(["product_owner"], "measurements", "view")).toEqual({ allowed: false, reason: "missing_role" });
    expect(decide(["product_owner"], "scoring_profile", "manage")).toEqual({ allowed: false, reason: "missing_role" });
    expect(decide(["product_owner"], "member_directory", "manage", null)).toEqual({ allowed: false, reason: "missing_role" });
  });
});
