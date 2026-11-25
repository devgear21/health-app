import { describe,expect,it } from "vitest";
import { deriveBadgeAwards } from "@/domain/engagement/badges";
import type { ParticipantScoreTrace } from "@/domain/scoring/engine";

const trace:ParticipantScoreTrace={configVersion:"v1",status:"eligible",reasons:[],healthScore:"92",improvementScore:"80",overallScore:"88",markers:{vo2:{baselineSelectedIds:["b"],currentSelectedIds:["c"],baselineScore:"91",currentScore:"93",rawChange:"2",protectedProgress:"10",cappedProgress:"10",originalProgress:"10",maintenanceEligible:true,maintenanceReason:"approved_healthy_band_maintained",selectedImprovement:"25",weight:"100",configuredWeight:"100",weightedHealth:"93",weightedImprovement:"25"}}};
const policy={version:"badge-v1",verifiedCompletion:true,healthyMaintenance:true,personalBest:true,markerAchievementThreshold:"90"};
describe("versioned badge awards",()=>{
  it("derives explainable completion, personal-best, maintenance and marker awards",()=>{expect(deriveBadgeAwards({trace,policy,previousOverallScores:["80","87.999"]}).map(row=>`${row.badgeKey}:${row.marker}`)).toEqual(["verified_completion:overall","personal_best:overall","healthy_maintenance:vo2","marker_achievement:vo2"]);});
  it("does not award a first-snapshot personal best or anything for provisional scores",()=>{expect(deriveBadgeAwards({trace,policy,previousOverallScores:[]}).some(row=>row.badgeKey==="personal_best")).toBe(false);expect(deriveBadgeAwards({trace:{...trace,status:"provisional",overallScore:null},policy,previousOverallScores:["50"]})).toEqual([]);});
  it("does not award verified completion to an incomplete participant",()=>{expect(deriveBadgeAwards({trace:{...trace,missingMarkers:["hba1c"]},policy,previousOverallScores:[]}).some(row=>row.badgeKey==="verified_completion")).toBe(false);});
  it("keeps recognition separate from score output",()=>{const before=structuredClone(trace);deriveBadgeAwards({trace,policy,previousOverallScores:["80"]});expect(trace).toEqual(before);});
});
describe("weekly streak badge",()=>{
  const streakPolicy={...policy,weeklyStreak:true};
  it("awards a streak badge with no points, even before the participant is ranked",()=>{
    const awards=deriveBadgeAwards({trace:{...trace,status:"provisional",overallScore:null},policy:streakPolicy,previousOverallScores:[],streakWeeks:4});
    expect(awards).toEqual([{badgeKey:"weekly_streak",marker:"overall",title:"4-week streak",explanation:"Logged at least one reading every week for 4 weeks in a row.",criteriaVersion:"badge-v1"}]);
  });
  it("awards nothing without a streak or when the badge policy switches it off",()=>{
    expect(deriveBadgeAwards({trace,policy:streakPolicy,previousOverallScores:[],streakWeeks:0}).some(row=>row.badgeKey==="weekly_streak")).toBe(false);
    expect(deriveBadgeAwards({trace,policy:{...streakPolicy,weeklyStreak:false},previousOverallScores:[],streakWeeks:5}).some(row=>row.badgeKey==="weekly_streak")).toBe(false);
  });
  it("describes a one-week streak in the singular",()=>{
    expect(deriveBadgeAwards({trace,policy:streakPolicy,previousOverallScores:[],streakWeeks:1}).find(row=>row.badgeKey==="weekly_streak")).toMatchObject({title:"1-week streak",explanation:"Logged at least one reading in the latest week."});
  });
});
