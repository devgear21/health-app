import { describe, expect, it } from "vitest";
import { buildLeaderboardProjection, displayScore, type LeaderboardSnapshot } from "@/domain/leaderboard/projection";

const participants = [
  { id:"a", alias:"Alpha", privacyPreset:"score_rank" as const },
  { id:"b", alias:"Bravo", privacyPreset:"marker_scores" as const },
  { id:"c", alias:"Charlie", privacyPreset:"approved_measurements" as const },
];
const snapshot = (participantId:string, score:string|null, rank:number|null, eligibility="eligible"):LeaderboardSnapshot => ({ participantId, eligibility, healthScore:score, improvementScore:score, overallScore:score, healthRank:rank, improvementRank:rank, overallRank:rank, trace:{markers:{vo2:{currentScore:"88.25"}}}, reasonCodes:eligibility==="eligible"?[]:["vo2:missing","sleep:missing"] });

describe("privacy-aware leaderboard projection",()=>{
  it("builds three exact-rank boards and reveals marker scores only when allowed",()=>{
    const result=buildLeaderboardProjection({participants,current:[snapshot("a","91.04",1),snapshot("b","89.99",2)],previous:[snapshot("a","88",2),snapshot("b","90",1)]});
    expect(result.boards.overall.map(row=>({id:row.participantId,rank:row.rank,movement:row.rankMovement}))).toEqual([{id:"a",rank:1,movement:1},{id:"b",rank:2,movement:-1}]);
    expect(result.boards.overall[0]!.markerScores).toBeNull();
    expect(result.boards.overall[1]!.markerScores).toEqual({vo2:"88.25"});
  });
  it("separates provisional participants without exposing reason text",()=>{
    const result=buildLeaderboardProjection({participants,current:[snapshot("c",null,null,"provisional")]});
    expect(result.boards.overall).toEqual([]);
    expect(result.provisional).toEqual([{participantId:"c",alias:"Charlie",status:"provisional",reasonCount:2}]);
  });
  it("rounds only at the display boundary",()=>{expect(displayScore("82.449999999999999")).toBe("82.4");expect(displayScore("82.45")).toBe("82.5");});
});
