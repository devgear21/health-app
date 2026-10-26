import { describe, expect, it } from "vitest";

import { authorizeGroupAction } from "@/domain/auth/authorization";

describe("group authorization", () => {
  it("denies users without a current active membership", () => {
    expect(authorizeGroupAction({ membershipStatus: null, roles: [] }, "view_group"))
      .toEqual({ allowed: false, reason: "inactive_membership" });
    expect(authorizeGroupAction({ membershipStatus: "removed", roles: ["competition_admin"] }, "manage_members"))
      .toEqual({ allowed: false, reason: "inactive_membership" });
  });

  it("does not grant administration through membership alone", () => {
    expect(authorizeGroupAction({ membershipStatus: "active", roles: [] }, "manage_members"))
      .toEqual({ allowed: false, reason: "missing_role" });
  });

  it.each([
    ["participant", "view_group"],
    ["reviewer", "review_evidence"],
    ["reviewer", "manage_scoring_profiles"],
    ["competition_admin", "manage_configuration"],
    ["competition_admin", "manage_imports"],
    ["competition_admin", "export_review"],
    ["competition_admin", "run_calculation"],
    ["competition_admin", "manage_publication"],
    ["competition_admin", "manage_members"],
    ["product_owner", "approve_policy"],
    ["product_owner", "export_review"],
  ] as const)("allows %s to %s", (role, action) => {
    expect(authorizeGroupAction({ membershipStatus: "active", roles: [role] }, action))
      .toEqual({ allowed: true });
  });

  it("requires an active, unrevoked role grant", () => {
    expect(authorizeGroupAction({
      membershipStatus: "active",
      roles: ["competition_admin"],
      revokedRoles: ["competition_admin"],
    }, "manage_members")).toEqual({ allowed: false, reason: "missing_role" });
  });

  it("does not let competition administration imply evidence-review access", () => {
    expect(authorizeGroupAction({ membershipStatus: "active", roles: ["competition_admin"] }, "review_evidence"))
      .toEqual({ allowed: false, reason: "missing_role" });
  });
});
