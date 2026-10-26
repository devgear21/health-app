import { describe, expect, it, vi } from "vitest";

import { authorizeSessionAction } from "@/server/auth/session-authorization";

describe("session-backed group authorization", () => {
  it("rejects a missing session before loading group access", async () => {
    const loadAccess = vi.fn();
    const onDenied = vi.fn();
    await expect(authorizeSessionAction({
      getSessionUserId: async () => null,
      loadAccess,
      onDenied,
    }, "group-id", "manage_members")).rejects.toEqual(expect.objectContaining({ code: "unauthenticated" }));
    expect(loadAccess).not.toHaveBeenCalled();
    expect(onDenied).toHaveBeenCalledWith({ userId: null, groupId: "group-id", action: "manage_members", reason: "unauthenticated" });
  });

  it("rejects an active participant without an administrative role", async () => {
    const onDenied = vi.fn();
    await expect(authorizeSessionAction({
      getSessionUserId: async () => "user-id",
      loadAccess: async () => ({ membershipStatus: "active", roles: ["participant"] }),
      onDenied,
    }, "group-id", "manage_members")).rejects.toEqual(expect.objectContaining({ code: "forbidden" }));
    expect(onDenied).toHaveBeenCalledWith({ userId: "user-id", groupId: "group-id", action: "manage_members", reason: "missing_role" });
  });

  it("returns the session user only for a current authorized grant", async () => {
    await expect(authorizeSessionAction({
      getSessionUserId: async () => "admin-id",
      loadAccess: async () => ({ membershipStatus: "active", roles: ["competition_admin"] }),
    }, "group-id", "manage_members")).resolves.toEqual({ userId: "admin-id" });
  });
});
