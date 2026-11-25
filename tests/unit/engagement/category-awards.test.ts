import { describe, expect, it } from "vitest";
import { awardsHeldBy, projectCategoryAwards, type CategoryCandidate } from "@/domain/engagement/category-awards";

const candidate = (participantId: string, ranks: { health: number | null; improvement: number | null }, progress: Record<string, string>, improvementScore: string | null = ranks.improvement === null ? null : String(10 - ranks.improvement)): CategoryCandidate => ({
  participantId, alias: participantId.toUpperCase(), healthRank: ranks.health, improvementRank: ranks.improvement, improvementScore,
  trace: { markers: Object.fromEntries(Object.entries(progress).map(([marker, value]) => [marker, { protectedProgress: value, cappedProgress: "1" }])) },
});

describe("the brief's category awards", () => {
  const candidates = [
    candidate("a", { health: 1, improvement: 3 }, { vo2: "10", body_fat: "40", sleep: "0" }),
    candidate("b", { health: 2, improvement: 1 }, { vo2: "60", body_fat: "40", hba1c: "5", sleep: "0" }),
    candidate("c", { health: 3, improvement: 2 }, { vo2: "20", waist_height: "15" }),
    candidate("x", { health: null, improvement: null }, { vo2: "99", hba1c: "99" }),
  ];
  const result = projectCategoryAwards(candidates);
  const holders = Object.fromEntries(result.map((award) => [award.key, award.winners.map((winner) => winner.participantId)]));

  it("gives each marker award to the biggest progress, not the best current score", () => {
    expect(holders.vo2).toEqual(["b"]);
    expect(holders.waist).toEqual(["c"]);
    expect(holders.metabolic).toEqual(["b"]);
  });

  it("shares tied awards", () => expect(holders.body_composition).toEqual(["a", "b"]));

  it("leaves out an award nobody has earned", () => expect(holders.sleep).toBeUndefined());

  it("takes Most Improved Overall and Highest Current Health from the top of those boards", () => {
    expect(holders.most_improved).toEqual(["b"]);
    expect(holders.highest_health).toEqual(["a"]);
  });

  it("gives Most Improved Overall only when the top improvement score is above 0, shared on a tie", () => {
    const board = (score: string) => [candidate("p", { health: 1, improvement: 1 }, {}, score), candidate("q", { health: 2, improvement: 1 }, {}, score)];
    const mostImproved = (score: string) => projectCategoryAwards(board(score)).find((award) => award.key === "most_improved");
    expect(mostImproved("0")).toBeUndefined();
    expect(mostImproved("-3")).toBeUndefined();
    expect(mostImproved("4.5")!.winners.map((winner) => winner.participantId)).toEqual(["p", "q"]);
    expect(projectCategoryAwards(board("0")).find((award) => award.key === "highest_health")!.winners.map((winner) => winner.participantId)).toEqual(["p"]);
  });

  it("never gives an award to someone who is not ranked", () => expect(Object.values(holders).flat()).not.toContain("x"));

  it("uses the season's progress formula", () => {
    expect(projectCategoryAwards(candidates, "capped").find((award) => award.key === "vo2")!.winners.map((winner) => winner.participantId)).toEqual(["a", "b", "c"]);
  });

  it("keeps the brief's order and titles", () => {
    expect(result.map((award) => award.title)).toEqual([
      "Biggest VO₂ Max Improvement", "Biggest Body Composition Improvement", "Biggest Waist Improvement",
      "Biggest Metabolic Health Improvement", "Most Improved Overall", "Highest Current Health Score",
    ]);
  });

  it("lists one participant's awards", () => {
    expect(awardsHeldBy(result, "b").map((award) => award.key)).toEqual(["vo2", "body_composition", "metabolic", "most_improved"]);
  });
});
