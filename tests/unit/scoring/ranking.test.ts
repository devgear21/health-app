import { describe, expect, it } from "vitest";
import { rankCompetition } from "@/domain/scoring/ranking";

describe("LDR-03 exact competition ranking", () => {
  it("assigns 1,2,2,4 and uses participant id only for stable display order", () => {
    expect(rankCompetition([
      { participantId: "d", score: "70" }, { participantId: "b", score: "80" },
      { participantId: "a", score: "90" }, { participantId: "c", score: "80" },
    ])).toEqual([
      { participantId: "a", score: "90", rank: 1 },
      { participantId: "b", score: "80", rank: 2 },
      { participantId: "c", score: "80", rank: 2 },
      { participantId: "d", score: "70", rank: 4 },
    ]);
  });

  it("does not merge distinct scores that display alike", () => {
    expect(rankCompetition([
      { participantId: "a", score: "80.04" }, { participantId: "b", score: "80.03" },
    ]).map((row) => row.rank)).toEqual([1, 2]);
  });
});
