import type { MarkerKey } from "@/domain/policies/config";
import { Decimal } from "@/domain/scoring/decimal";

export type CategoryCandidate={participantId:string;alias:string;eligibility:string;trace:unknown};
export type CategoryAward={marker:MarkerKey;title:string;score:string;winners:Array<{participantId:string;alias:string}>;eligibleCount:number};

export function projectCategoryAwards(candidates:CategoryCandidate[],minimumEligible:number):CategoryAward[]{
  if(!Number.isInteger(minimumEligible)||minimumEligible<2)throw new RangeError("category minimum must be at least two");
  const output:CategoryAward[]=[];
  for(const marker of ["vo2","waist_height","hba1c","blood_pressure","body_fat","sleep"] as const){
    const eligible=candidates.flatMap(candidate=>{if(candidate.eligibility!=="eligible"||!candidate.trace||typeof candidate.trace!=="object")return[];const markers=(candidate.trace as {markers?:unknown}).markers;if(!markers||typeof markers!=="object"||Array.isArray(markers))return[];const entry=(markers as Record<string,unknown>)[marker];if(!entry||typeof entry!=="object"||Array.isArray(entry))return[];const score=(entry as {currentScore?:unknown}).currentScore;return typeof score==="string"?[{participantId:candidate.participantId,alias:candidate.alias,score}]:[];});
    if(eligible.length<minimumEligible)continue;const best=eligible.reduce((value,row)=>Decimal.max(value,row.score),new Decimal(0));const winners=eligible.filter(row=>new Decimal(row.score).eq(best)).sort((a,b)=>a.participantId.localeCompare(b.participantId)).map(({participantId,alias})=>({participantId,alias}));output.push({marker,title:`${label(marker)} leader`,score:best.toString(),winners,eligibleCount:eligible.length});
  }
  return output;
}
function label(marker:MarkerKey):string{return ({vo2:"VO₂",waist_height:"Waist-to-height",hba1c:"HbA1c",blood_pressure:"Blood pressure",body_fat:"Body fat",sleep:"Sleep"})[marker];}
