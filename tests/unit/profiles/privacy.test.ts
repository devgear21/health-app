import { describe, expect, it } from "vitest";

import { projectPeerProfile, type PeerProfileSource } from "@/domain/profiles/privacy";

const progress = [{ marker: "sleep" as const, counted: true, unit: "h", baselineReading: "7", currentReading: "7.4", change: "+0.4", percentChange: "+5.7%", baselineScore: "80", currentScore: "84", healthPoints: "0.4" }];
const source: PeerProfileSource = {
  alias: "River", hasPhoto: true,
  scores: { overall: "82.4", health: "84", improvement: "78.5" }, ranks: { overall: 3, health: 2, improvement: 5 }, movement: 1,
  recognitions: [{ title: "Personal best", marker: null }, { title: "Sleep achievement", marker: "sleep" }],
  markerScores: { sleep: "84", resting_heart_rate: "79" },
  progress,
};

describe("peer profile projections", () => {
  it("shows scores, ranks and whole-score recognition only for the minimum preset", () => {
    const view = projectPeerProfile(source, "score_rank");
    expect(view).toEqual({ alias: "River", hasPhoto: true, scores: source.scores, ranks: source.ranks, movement: 1, recognitions: [{ title: "Personal best", marker: null }] });
  });

  it("adds marker scores and marker recognition without measurements", () => {
    const view = projectPeerProfile(source, "marker_scores");
    expect(view.markerScores).toEqual(source.markerScores);
    expect(view.recognitions).toHaveLength(2);
    expect(view).not.toHaveProperty("progress");
  });

  it("adds approved measurements at the broadest preset and never private scoring attributes", () => {
    const view = projectPeerProfile({ ...source, privateScoring: { heightCm: "171.2" } } as PeerProfileSource, "approved_measurements");
    expect(view.progress).toEqual(progress);
    expect(view).not.toHaveProperty("privateScoring");
  });
});
