import { describe, expect, it } from "vitest";

import { currentSeason, type SeasonState } from "@/domain/rosters/current-season";

const season = (id: string, state: SeasonState, startsOn: string) => ({ id, name: `Season ${id}`, state, startsOn });

describe("current season", () => {
  it("is the running season, even when the latest publication belongs to an earlier one", () => {
    const seasons = [season("spring", "ended", "2026-03-01"), season("summer", "active", "2026-06-01")];
    expect(currentSeason(seasons, { publishedSeasonId: "spring" })?.id).toBe("summer");
  });

  it("is the newest running season when more than one is active", () => {
    const seasons = [season("old", "active", "2026-01-01"), season("new", "active", "2026-06-01")];
    expect(currentSeason(seasons, { publishedSeasonId: null })?.id).toBe("new");
  });

  it("is the next approved season to start when none is running", () => {
    const seasons = [season("later", "approved", "2027-03-01"), season("soon", "approved", "2027-01-01"), season("spring", "ended", "2026-03-01")];
    expect(currentSeason(seasons, { publishedSeasonId: "spring" })?.id).toBe("soon");
  });

  it("falls back to the season of the latest publication once nothing is running or approved", () => {
    const seasons = [season("spring", "ended", "2026-03-01"), season("winter", "archived", "2025-12-01")];
    expect(currentSeason(seasons, { publishedSeasonId: "spring" })?.id).toBe("spring");
  });

  it("never picks a draft season, and is undefined when there is nothing else", () => {
    expect(currentSeason([season("next", "draft", "2027-01-01")], { publishedSeasonId: null })).toBeUndefined();
  });
});
