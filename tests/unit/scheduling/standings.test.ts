import { describe, expect, it } from "vitest";

import { publicationEmail, scheduledPublishingPaused, standingsAreFinal } from "@/domain/scheduling/standings";

describe("which email a publication sends", () => {
  it("sends nothing for a scheduled daily update", () => {
    expect(publicationEmail({ schedule: "daily", replacesEarlier: false })).toBeNull();
    expect(publicationEmail({ schedule: "daily", replacesEarlier: true })).toBeNull();
  });

  it("sends the results email for the final standings", () => {
    expect(publicationEmail({ schedule: "final", replacesEarlier: true })).toBe("published");
  });

  it("keeps the existing emails for an admin's manual publication", () => {
    expect(publicationEmail({ schedule: null, replacesEarlier: false })).toBe("published");
    expect(publicationEmail({ schedule: null, replacesEarlier: true })).toBe("replaced");
  });
});

describe("final standings", () => {
  it("are live while the season is running, even on the last-day publication", () => {
    expect(standingsAreFinal({ seasonEnded: false, seasonEndsOn: "2026-09-30", asOf: "2026-09-30" })).toBe(false);
  });

  it("become final when the season is ended after the last-day publication", () => {
    expect(standingsAreFinal({ seasonEnded: true, seasonEndsOn: "2026-09-30", asOf: "2026-09-30" })).toBe(true);
  });

  it("are not final if the season is ended before its last day has been published", () => {
    expect(standingsAreFinal({ seasonEnded: true, seasonEndsOn: "2026-09-30", asOf: "2026-09-29" })).toBe(false);
    expect(standingsAreFinal({ seasonEnded: true, seasonEndsOn: "2026-09-30", asOf: null })).toBe(false);
  });
});

describe("auto-publishing after an admin withdraws the standings", () => {
  it("publishes scheduled runs while nothing has been withdrawn", () => {
    expect(scheduledPublishingPaused([])).toBe(false);
    expect(scheduledPublishingPaused([{ sequence: 1, state: "superseded" }, { sequence: 2, state: "published" }])).toBe(false);
  });
  it("pauses once the latest publication was withdrawn, so a daily run does not put it straight back", () => {
    expect(scheduledPublishingPaused([{ sequence: 1, state: "superseded" }, { sequence: 2, state: "unpublished" }])).toBe(true);
  });
  it("resumes once an admin publishes by hand again", () => {
    expect(scheduledPublishingPaused([{ sequence: 3, state: "published" }, { sequence: 2, state: "unpublished" }])).toBe(false);
  });
});
