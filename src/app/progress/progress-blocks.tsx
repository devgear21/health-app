import type { ProgressBlock } from "@/domain/dashboard/progress";
import { displayScore } from "@/domain/leaderboard/projection";
import type { MarkerKey } from "@/domain/policies/config";
import { Icon } from "@/ui/icons";
import { LineArt } from "@/ui/line-art";
import { markerStyle } from "@/ui/marker-style";

const markerLabels:Record<MarkerKey,string>={vo2:"VO₂ max",waist_height:"Waist-to-height",hba1c:"HbA1c",resting_heart_rate:"Resting heart rate",body_fat:"Body fat",sleep:"Sleep"};

function signedPoints(points:string):string{const shown=displayScore(points);return shown.startsWith("-")?`−${shown.slice(1)}`:shown==="0.0"?shown:`+${shown}`;}
function withUnit(reading:string|null,unit:string):string{return reading===null?"—":`${reading}${unit?` ${unit}`:""}`;}

/** One block per marker: baseline, current, change and the health points it earned. Shared by the Progress page and peer profiles. */
export function ProgressBlocks({blocks,verified=[]}:{blocks:ProgressBlock[];verified?:MarkerKey[]}){
  return <div className="progress-blocks">{blocks.map(block=><article className={`progress-block${block.counted?"":" is-not-counted"}`} id={block.marker} key={block.marker}>
    <header className={markerStyle[block.marker].field}><h2>{markerLabels[block.marker]}</h2>{block.counted&&<span className={`verified-tag${verified.includes(block.marker)?" is-verified":""}`}>{verified.includes(block.marker)?<><Icon name="verified" size={16}/>Verified</>:"Self-reported"}</span>}<LineArt kind={markerStyle[block.marker].art}/></header>
    <dl>
      <div><dt>Baseline</dt><dd>{withUnit(block.baselineReading,block.unit)}</dd></div>
      <div><dt>Current</dt><dd>{withUnit(block.currentReading,block.unit)}</dd></div>
      <div><dt>Change</dt><dd>{block.change??"—"}{block.percentChange&&<small>{block.percentChange}</small>}</dd></div>
      <div><dt>Health points</dt><dd>{block.healthPoints===null?"—":signedPoints(block.healthPoints)}{block.baselineScore!==null&&block.currentScore!==null&&<small>score {displayScore(block.baselineScore)} → {displayScore(block.currentScore)}</small>}</dd></div>
    </dl>
    {!block.counted&&<p>Not counted yet. It needs readings at the start and the end of the season.</p>}
  </article>)}</div>;
}
