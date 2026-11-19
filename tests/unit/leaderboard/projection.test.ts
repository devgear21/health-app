import { describe, expect, it } from "vitest";
import { buildLeaderboardTable, displayScore, unrankedReason, type LeaderboardSnapshot } from "@/domain/leaderboard/projection";

const participants = [
  { id:"a", alias:"Alpha", privacyPreset:"score_rank" as const },
  { id:"b", alias:"Bravo", privacyPreset:"marker_scores" as const },
  { id:"c", alias:"Charlie", privacyPreset:"approved_measurements" as const },
];
const snapshot = (participantId:string, scores:{overall:string;health:string;improvement:string}|null, ranks:{overall:number;health:number;improvement:number}|null, trace:Record<string,unknown> = {markers:{vo2:{currentScore:"88.25"}}}):LeaderboardSnapshot => ({
  participantId, eligibility:scores?"eligible":"provisional",
  overallScore:scores?.overall??null, healthScore:scores?.health??null, improvementScore:scores?.improvement??null,
  overallRank:ranks?.overall??null, healthRank:ranks?.health??null, improvementRank:ranks?.improvement??null,
  trace, reasonCodes:scores?[]:["vo2:current_missing"],
});

describe("one leaderboard table",()=>{
  const current=[
    snapshot("a",{overall:"83.1",health:"87",improvement:"74"},{overall:1,health:1,improvement:2}),
    snapshot("b",{overall:"77",health:"71",improvement:"91"},{overall:2,health:2,improvement:1},{markers:{vo2:{currentScore:"88.25"}},coveredMarkers:["vo2","waist_height","resting_heart_rate","body_fat","sleep"],missingMarkers:["hba1c"]}),
  ];
  const previous=[
    snapshot("a",{overall:"80",health:"80",improvement:"80"},{overall:2,health:1,improvement:1}),
    snapshot("b",{overall:"81",health:"79",improvement:"81"},{overall:1,health:2,improvement:2}),
  ];

  it("shows all three scores on each row, ordered and ranked by Overall by default",()=>{
    const table=buildLeaderboardTable({participants,current,previous});
    expect(table.ranked.map(row=>({id:row.participantId,rank:row.rank,movement:row.rankMovement,scores:row.scores}))).toEqual([
      {id:"a",rank:1,movement:1,scores:{overall:"83.1",health:"87",improvement:"74"}},
      {id:"b",rank:2,movement:-1,scores:{overall:"77",health:"71",improvement:"91"}},
    ]);
  });

  it("re-orders and re-ranks by the chosen board",()=>{
    const table=buildLeaderboardTable({participants,current,previous},"improvement");
    expect(table.ranked.map(row=>({id:row.participantId,rank:row.rank,movement:row.rankMovement}))).toEqual([{id:"b",rank:1,movement:1},{id:"a",rank:2,movement:-1}]);
  });

  it("marks incomplete participants with their marker coverage",()=>{
    const table=buildLeaderboardTable({participants,current});
    expect(table.ranked.find(row=>row.participantId==="b")!.coverage).toEqual({covered:5,active:6});
    expect(table.ranked.find(row=>row.participantId==="a")!.coverage).toBeNull();
  });

  it("counts the scored markers that rest on verified readings",()=>{
    const verifiedCurrent=[snapshot("a",{overall:"83.1",health:"87",improvement:"74"},{overall:1,health:1,improvement:1},{markers:{vo2:{currentScore:"90",currentSelectedIds:["v1"]},hba1c:{currentScore:"80",currentSelectedIds:["h1"]}}})];
    expect(buildLeaderboardTable({participants,current:verifiedCurrent,verifiedMeasurementIds:new Set(["h1"])}).ranked[0]!.verification).toEqual({verified:1,scored:2});
    expect(buildLeaderboardTable({participants,current:verifiedCurrent}).ranked[0]!.verification).toEqual({verified:0,scored:2});
  });

  it("reveals marker scores only when the privacy preset allows",()=>{
    const table=buildLeaderboardTable({participants,current});
    expect(table.ranked[0]!.markerScores).toBeNull();
    expect(table.ranked[1]!.markerScores).toEqual({vo2:"88.25"});
  });

  it("lists unranked participants separately with a plain reason",()=>{
    const table=buildLeaderboardTable({participants,current:[...current,snapshot("c",null,null,{missingMarkers:["vo2"],reasons:["vo2:current_missing","coverage:required_marker_missing:vo2"]})]});
    expect(table.ranked.map(row=>row.participantId)).not.toContain("c");
    expect(table.unranked).toEqual([{participantId:"c",alias:"Charlie",hasPhoto:false,reason:"Needs VO₂ max"}]);
  });

  it("rounds only at the display boundary",()=>{expect(displayScore("82.449999999999999")).toBe("82.4");expect(displayScore("82.45")).toBe("82.5");});
});

describe("plain unranked reasons",()=>{
  it("names a missing required marker first",()=>expect(unrankedReason({missingMarkers:["hba1c","vo2"],reasons:["coverage:required_marker_missing:vo2","coverage:below_minimum:4_of_5"]})).toBe("Needs VO₂ max"));
  it("counts how many more markers are needed",()=>expect(unrankedReason({missingMarkers:["hba1c","sleep"],reasons:["coverage:below_minimum:4_of_5"]})).toBe("Needs 1 more marker"));
  it("names the missing markers when a season needs them all",()=>expect(unrankedReason({missingMarkers:["hba1c","sleep"],reasons:["hba1c:current_missing","sleep:baseline_missing"]})).toBe("Needs HbA1c and sleep"));
  it("explains withdrawn health-data consent",()=>expect(unrankedReason({reasons:["health_data_consent_withdrawn"]})).toBe("Not sharing health data"));
  it("falls back to a neutral reason for older snapshots",()=>expect(unrankedReason(null)).toBe("Waiting on readings"));
});
