import type { MarkerKey } from "@/domain/policies/config";
import { Decimal } from "@/domain/scoring/decimal";
import type { ParticipantScoreTrace } from "@/domain/scoring/engine";

export type BadgePolicy = { version:string; verifiedCompletion:boolean; healthyMaintenance:boolean; personalBest:boolean; markerAchievementThreshold:string; weeklyStreak?:boolean };
export type BadgeAward = { badgeKey:"verified_completion"|"healthy_maintenance"|"personal_best"|"marker_achievement"|"weekly_streak"; marker:MarkerKey|"overall"; title:string; explanation:string; criteriaVersion:string };

/** Badges never carry points. `streakWeeks` is the participant's current weekly streak (see `weeklyStreak`); the streak badge does not depend on being ranked. */
export function deriveBadgeAwards(input:{trace:ParticipantScoreTrace;policy:BadgePolicy;previousOverallScores:string[];streakWeeks?:number}):BadgeAward[]{
  const {trace,policy}=input;const awards:BadgeAward[]=[];const streak=input.streakWeeks??0;
  if(policy.weeklyStreak&&streak>0)awards.push({badgeKey:"weekly_streak",marker:"overall",title:`${streak}-week streak`,explanation:streak===1?"Logged at least one reading in the latest week.":`Logged at least one reading every week for ${streak} weeks in a row.`,criteriaVersion:policy.version});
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

/** Consecutive Monday-to-Sunday weeks (in the participant's time zone) with at least one submitted measurement, counted back from the current week. The current, unfinished week adds to the streak when it has a submission and never breaks it. */
/**
 * The submission times that count towards the weekly streak: every submitted reading except rejected and superseded
 * ones (a reading still waiting for review counts). The home screen and the calculation both use this definition.
 */
export function streakSubmissions(measurements:ReadonlyArray<{submittedAt:string;reviewDecision:string|null;superseded:boolean}>):string[]{
  return measurements.filter(measurement=>measurement.reviewDecision!=="rejected"&&!measurement.superseded).map(measurement=>measurement.submittedAt);
}

export function weeklyStreak(input:{submittedAt:string[];timeZone:string;asOf:string}):number{
  const weeks=new Set(input.submittedAt.filter(at=>Date.parse(at)<=Date.parse(input.asOf)).map(at=>weekIndex(at,input.timeZone)));
  const current=weekIndex(input.asOf,input.timeZone);
  let week=weeks.has(current)?current:current-1;let streak=0;
  while(weeks.has(week)){streak++;week--;}
  return streak;
}

function weekIndex(instant:string,timeZone:string):number{
  const localDay=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(instant));
  const epochDay=Math.floor(Date.parse(`${localDay}T00:00:00Z`)/86_400_000);
  // 1970-01-01 was a Thursday; shifting by 3 makes weeks start on Monday.
  return Math.floor((epochDay+3)/7);
}

function label(marker:MarkerKey):string{return ({vo2:"VO₂",waist_height:"Waist-to-height",hba1c:"HbA1c",resting_heart_rate:"Resting heart rate",body_fat:"Body fat",sleep:"Sleep"})[marker];}
