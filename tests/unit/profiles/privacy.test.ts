import { describe, expect, it } from "vitest";

import { projectPeerProfile } from "@/domain/profiles/privacy";

const profile = {
  alias: "River",
  score: "82.4",
  rank: 3,
  markerScores: { sleep: "84", bloodPressure: "79" },
  approvedMeasurements: { sleep: "7.4 h", bloodPressure: "118/76 mmHg" },
  privateScoring: { ageBand: "40-49", referenceCategory: "draft-a", heightCm: "171.2" },
};

describe("peer profile projections", () => {
  it("returns only alias, score and rank for the minimum preset", () => {
    expect(projectPeerProfile(profile, "score_rank")).toEqual({ alias: "River", score: "82.4", rank: 3 });
  });

  it("adds marker scores without private scoring attributes", () => {
    expect(projectPeerProfile(profile, "marker_scores")).toEqual({
      alias: "River", score: "82.4", rank: 3, markerScores: profile.markerScores,
    });
  });

  it("adds only approved measurements at the broadest preset", () => {
    const view = projectPeerProfile(profile, "approved_measurements");
    expect(view).toEqual({
      alias: "River", score: "82.4", rank: 3,
      markerScores: profile.markerScores,
      approvedMeasurements: profile.approvedMeasurements,
    });
    expect(view).not.toHaveProperty("privateScoring");
  });
});
