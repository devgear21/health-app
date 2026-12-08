import { describe, expect, it } from "vitest";

import { friendRequestsBadge } from "@/domain/friends/requests-badge";

describe("the app bar's friend requests badge", () => {
  it("shows no badge when nobody is waiting on an answer", () => {
    expect(friendRequestsBadge(0)).toEqual({ label: "Friends", badge: null });
  });

  it("counts one incoming request", () => {
    expect(friendRequestsBadge(1)).toEqual({ label: "Friends, 1 friend request", badge: "1" });
  });

  it("counts several incoming requests", () => {
    expect(friendRequestsBadge(3)).toEqual({ label: "Friends, 3 friend requests", badge: "3" });
  });

  it("keeps the badge short for a large count while the label says the full number", () => {
    expect(friendRequestsBadge(12)).toEqual({ label: "Friends, 12 friend requests", badge: "9+" });
  });
});
