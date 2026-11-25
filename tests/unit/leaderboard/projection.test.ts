import { describe, expect, it } from "vitest";
import { buildLeaderboardTable, comparisonPublication, displayScore, lastUpdated, standingsHistory, unrankedReason, type LeaderboardSnapshot } from "@/domain/leaderboard/projection";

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
  it("says which required marker expired",()=>expect(unrankedReason({missingMarkers:["hba1c"],reasons:["hba1c:hba1c_evidence_expired","coverage:required_marker_missing:hba1c"]})).toBe("HbA1c expired"));
  it("names expired markers alongside markers still needed",()=>expect(unrankedReason({missingMarkers:["vo2","hba1c"],reasons:["vo2:vo2_evidence_missing","hba1c:hba1c_evidence_expired","coverage:required_marker_missing:vo2","coverage:required_marker_missing:hba1c"]})).toBe("Needs VO₂ max · HbA1c expired"));
  it("adds the expired marker to a marker shortfall",()=>expect(unrankedReason({missingMarkers:["sleep","hba1c"],reasons:["sleep:sleep_evidence_missing","hba1c:hba1c_evidence_expired","coverage:below_minimum:4_of_5"]})).toBe("Needs 1 more marker · HbA1c expired"));
  it("never shows a value, even when the trace holds one",()=>expect(unrankedReason({missingMarkers:["hba1c"],reasons:["hba1c:hba1c_evidence_expired"],evidence:{current:{hba1c:{reading:"5.9",expiresOn:"2026-11-20"}}}})).toBe("HbA1c expired"));
});

describe("incomplete rows",()=>{
  it("note an expired marker next to the coverage, without its value",()=>{
    const trace={markers:{vo2:{currentScore:"88.25"}},coveredMarkers:["vo2","waist_height","resting_heart_rate","body_fat","sleep"],missingMarkers:["hba1c"],reasons:["hba1c:hba1c_evidence_expired"],evidence:{current:{hba1c:{reading:"5.9"}}}};
    const [row]=buildLeaderboardTable({participants,current:[snapshot("a",{overall:"80",health:"80",improvement:"80"},{overall:1,health:1,improvement:1},trace)]}).ranked;
    expect(row!.coverage).toEqual({covered:5,active:6});
    expect(row!.expired).toBe("HbA1c expired");
  });
  it("have no expiry note when nothing expired",()=>{
    const [row]=buildLeaderboardTable({participants,current:[snapshot("a",{overall:"80",health:"80",improvement:"80"},{overall:1,health:1,improvement:1})]}).ranked;
    expect(row!.expired).toBeNull();
  });
});

describe("when the standings were last updated",()=>{
  const now=new Date("2026-11-21T15:00:00Z");
  it("says today with the time in the viewer's time zone",()=>expect(lastUpdated(new Date("2026-11-21T02:05:00Z"),now,"Europe/London")).toBe("Updated today at 02:05"));
  it("says yesterday",()=>expect(lastUpdated(new Date("2026-11-20T02:05:00Z"),now,"Europe/London")).toBe("Updated yesterday at 02:05"));
  it("gives the date for older updates",()=>expect(lastUpdated(new Date("2026-11-14T02:05:00Z"),now,"Europe/London")).toBe("Updated 14 Nov at 02:05"));
  it("uses the viewer's calendar day, not the server's",()=>expect(lastUpdated(new Date("2026-11-21T02:05:00Z"),new Date("2026-11-21T06:00:00Z"),"America/New_York")).toBe("Updated yesterday at 21:05"));
});

describe("movement this week",()=>{
  const at=(day:string,runId:string)=>({runId,publishedAt:new Date(`${day}T02:05:00Z`)});
  const history=[at("2026-11-01","r1"),at("2026-11-07","r2"),at("2026-11-08","r3"),at("2026-11-09","r4"),at("2026-11-15","r5")];

  it("compares against the publication from seven days earlier",()=>{
    expect(comparisonPublication(history,at("2026-11-15","r5"))?.runId).toBe("r3");
  });
  it("uses the latest publication at least seven days old when that day has none",()=>{
    expect(comparisonPublication(history,at("2026-11-14","r9"))?.runId).toBe("r2");
  });
  it("falls back to the earliest publication when there are fewer than seven days of them",()=>{
    expect(comparisonPublication(history,at("2026-11-07","r2"))?.runId).toBe("r1");
    expect(comparisonPublication(history.slice(1),at("2026-11-09","r4"))?.runId).toBe("r2");
  });
  it("has nothing to compare against on the first publication",()=>{
    expect(comparisonPublication(history,at("2026-11-01","r1"))).toBeNull();
  });
  it("compares against superseded publications, since every daily update supersedes the one before",()=>{
    const daily=history.map((publication,index)=>({...publication,state:index===history.length-1?"published" as const:"superseded" as const}));
    expect(comparisonPublication(daily,at("2026-11-15","r5"))?.runId).toBe("r3");
  });
  it("never compares against a withdrawn publication",()=>{
    const withWithdrawn=history.map(publication=>({...publication,state:publication.runId==="r3"?"unpublished" as const:"superseded" as const}));
    expect(comparisonPublication(withWithdrawn,at("2026-11-15","r5"))?.runId).toBe("r2");
  });
});

describe("standings history",()=>{
  const publication=(id:string,asOf:string,state:"published"|"superseded"|"unpublished",supersedesId:string|null=null)=>({id,asOf,state,supersedesId});
  const ids=(publications:ReturnType<typeof publication>[])=>standingsHistory(publications).map(entry=>entry.id);

  it("holds the current publication and each one a later day's update replaced",()=>{
    expect(ids([publication("p1","2026-11-01","superseded"),publication("p2","2026-11-02","superseded","p1"),publication("p3","2026-11-03","published","p2")])).toEqual(["p1","p2","p3"]);
  });
  it("leaves out a publication replaced on the same as-of day, since an admin replaced it because it was wrong",()=>{
    expect(ids([publication("p1","2026-11-01","superseded"),publication("p2","2026-11-02","superseded","p1"),publication("p3","2026-11-02","published","p2")])).toEqual(["p1","p3"]);
  });
  it("never holds a withdrawn publication",()=>{
    expect(ids([publication("p1","2026-11-01","superseded"),publication("p2","2026-11-02","unpublished","p1")])).toEqual(["p1"]);
  });
});
