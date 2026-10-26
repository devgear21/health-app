import {describe,expect,it} from "vitest";
import {projectCategoryAwards} from "@/domain/engagement/category-awards";
const row=(participantId:string,alias:string,score:string,eligibility="eligible")=>({participantId,alias,eligibility,trace:{markers:{vo2:{currentScore:score}}}});
describe("category award projection",()=>{
  it("preserves exact-score ties and deterministic winner order",()=>{expect(projectCategoryAwards([row("b","Bravo","91.000"),row("a","Alpha","91"),row("c","Charlie","90.99")],2)).toEqual([{marker:"vo2",title:"VO₂ leader",score:"91",winners:[{participantId:"a",alias:"Alpha"},{participantId:"b",alias:"Bravo"}],eligibleCount:3}]);});
  it("withholds categories without sufficient eligible coverage",()=>{expect(projectCategoryAwards([row("a","Alpha","95"),row("b","Bravo","99","provisional")],2)).toEqual([]);});
  it("rejects a one-person competition threshold",()=>{expect(()=>projectCategoryAwards([],1)).toThrow(/at least two/);});
});
