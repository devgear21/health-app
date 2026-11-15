import type { MarkerKey } from "@/domain/policies/config";
import { Decimal } from "@/domain/scoring/decimal";
import type { ParticipantScoreTrace } from "@/domain/scoring/engine";

export type BadgePolicy = { version:string; verifiedCompletion:boolean; healthyMaintenance:boolean; personalBest:boolean; markerAchievementThreshold:string; categoryMinimumEligible?:number };
export type BadgeAward = { badgeKey:"verified_completion"|"healthy_maintenance"|"personal_best"|"marker_achievement"; marker:MarkerKey|"overall"; title:string; explanation:string; criteriaVersion:string };

export function deriveBadgeAwards(input:{trace:ParticipantScoreTrace;policy:BadgePolicy;previousOverallScores:string[]}):BadgeAward[]{
  const {trace,policy}=input;const awards:BadgeAward[]=[];
  if(trace.status!=="eligible"||trace.overallScore===null)return awards;
  if(policy.verifiedCompletion&&!trace.missingMarkers?.length)awards.push({badgeKey:"verified_completion",marker:"overall",title:"Verified completion",explanation:"All active markers had eligible, comparable baseline and current evidence in this calculation.",criteriaVersion:policy.version});
  if(policy.personalBest&&input.previousOverallScores.length&&input.previousOverallScores.every(score=>new Decimal(trace.overallScore!).gt(score)))awards.push({badgeKey:"personal_best",marker:"overall",title:"Personal best",explanation:"This exact overall score is higher than every earlier completed snapshot in the season.",criteriaVersion:policy.version});
  const threshold=new Decimal(policy.markerAchievementThreshold);
  for(const marker of Object.keys(trace.markers).sort() as MarkerKey[]){
    const markerTrace=trace.markers[marker];if(!markerTrace)continue;
    if(policy.healthyMaintenance&&markerTrace.maintenanceEligible)awards.push({badgeKey:"healthy_maintenance",marker,title:`${label(marker)} maintenance`,explanation:"Eligible, comparable baseline and current scores both remained inside the configured healthy band.",criteriaVersion:policy.version});
    if(new Decimal(markerTrace.currentScore).gte(threshold))awards.push({badgeKey:"marker_achievement",marker,title:`${label(marker)} achievement`,explanation:`The current marker score met the configured ${policy.markerAchievementThreshold}-point achievement threshold.`,criteriaVersion:policy.version});
  }
  return awards;
}

function label(marker:MarkerKey):string{return ({vo2:"VO₂",waist_height:"Waist-to-height",hba1c:"HbA1c",blood_pressure:"Blood pressure",body_fat:"Body fat",sleep:"Sleep"})[marker];}
