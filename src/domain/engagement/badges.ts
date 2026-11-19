import type { MarkerKey } from "@/domain/policies/config";
import { Decimal } from "@/domain/scoring/decimal";
import type { ParticipantScoreTrace } from "@/domain/scoring/engine";

export type BadgePolicy = { version:string; verifiedCompletion:boolean; healthyMaintenance:boolean; personalBest:boolean; markerAchievementThreshold:string };
export type BadgeAward = { badgeKey:"verified_completion"|"healthy_maintenance"|"personal_best"|"marker_achievement"; marker:MarkerKey|"overall"; title:string; explanation:string; criteriaVersion:string };

export function deriveBadgeAwards(input:{trace:ParticipantScoreTrace;policy:BadgePolicy;previousOverallScores:string[]}):BadgeAward[]{
  const {trace,policy}=input;const awards:BadgeAward[]=[];
  if(trace.status!=="eligible"||trace.overallScore===null)return awards;
  if(policy.verifiedCompletion&&!trace.missingMarkers?.length)awards.push({badgeKey:"verified_completion",marker:"overall",title:"Verified completion",explanation:"Every marker counted, at the start and the end of the season.",criteriaVersion:policy.version});
  if(policy.personalBest&&input.previousOverallScores.length&&input.previousOverallScores.every(score=>new Decimal(trace.overallScore!).gt(score)))awards.push({badgeKey:"personal_best",marker:"overall",title:"Personal best",explanation:"Your best score so far this season.",criteriaVersion:policy.version});
  const threshold=new Decimal(policy.markerAchievementThreshold);
  for(const marker of Object.keys(trace.markers).sort() as MarkerKey[]){
    const markerTrace=trace.markers[marker];if(!markerTrace)continue;
    if(policy.healthyMaintenance&&markerTrace.maintenanceEligible)awards.push({badgeKey:"healthy_maintenance",marker,title:`${label(marker)} maintenance`,explanation:"Stayed in the healthy range from the start of the season to the end.",criteriaVersion:policy.version});
    if(new Decimal(markerTrace.currentScore).gte(threshold))awards.push({badgeKey:"marker_achievement",marker,title:`${label(marker)} achievement`,explanation:`Scored ${policy.markerAchievementThreshold} or more on this marker.`,criteriaVersion:policy.version});
  }
  return awards;
}

function label(marker:MarkerKey):string{return ({vo2:"VO₂",waist_height:"Waist-to-height",hba1c:"HbA1c",resting_heart_rate:"Resting heart rate",body_fat:"Body fat",sleep:"Sleep"})[marker];}
