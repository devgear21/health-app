"use client";

import { useMemo, useState, type FormEvent } from "react";

import type { MarkerKey } from "@/domain/policies/config";
import { checkScoringForm, evidenceRowLabels, evidenceRows, formMarkerLabels, formMarkers, formValuesFromRules, rulesFromForm, type EvidenceRow, type ScoringFormValues } from "@/domain/policies/scoring-form";
import { Decimal } from "@/domain/scoring/decimal";

const formKeys=["weights","activeMarkers","healthShare","improvementShare","maintenanceCredit","progressMode","progressGap","minimumMarkers","requiredMarkers","evidenceRules"];
const progressModes:Array<{value:ScoringFormValues["progressMode"];label:string}>=[{value:"protected",label:"Protected gap (recommended)"},{value:"capped",label:"Capped"},{value:"original",label:"Original"}];

function otherSettings(rules:Record<string,unknown>):string{return JSON.stringify(Object.fromEntries(Object.entries(rules).filter(([key])=>!formKeys.includes(key))),null,2);}
function total(values:ScoringFormValues):string{try{return Decimal.sum(...formMarkers.map(marker=>new Decimal(values.weights[marker]||"0"))).toString();}catch{return "?";}}

/** Scoring settings as fields, prefilled from the latest configuration; saving creates a new draft. */
export function ScoringConfigForm(props:{startingRules:Record<string,unknown>;pending:boolean;onSave:(input:{version:string;rationale:string;rules:Record<string,unknown>})=>Promise<boolean>;placeholder:string}){
  const [values,setValues]=useState(()=>formValuesFromRules(props.startingRules));
  const [advanced,setAdvanced]=useState(()=>otherSettings(props.startingRules));
  const [error,setError]=useState("");
  const problems=useMemo(()=>checkScoringForm(values),[values]);
  const setWeight=(marker:MarkerKey,weight:string)=>setValues(current=>({...current,weights:{...current.weights,[marker]:weight}}));
  const toggleRequired=(marker:MarkerKey)=>setValues(current=>({...current,requiredMarkers:current.requiredMarkers.includes(marker)?current.requiredMarkers.filter(item=>item!==marker):[...current.requiredMarkers,marker]}));
  const setEvidence=(row:EvidenceRow,field:"windowDays"|"minimumReadings",value:string)=>setValues(current=>({...current,evidence:{...current.evidence,[row]:{...current.evidence[row],[field]:value}}}));
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");
    if(problems.length)return;
    let base:Record<string,unknown>;
    try{const parsed:unknown=JSON.parse(advanced);if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("not an object");base=parsed as Record<string,unknown>;}catch{setError("Advanced settings must be a valid JSON object.");return;}
    const data=new FormData(event.currentTarget);
    await props.onSave({version:String(data.get("version")),rationale:String(data.get("rationale")),rules:rulesFromForm(values,base)});
  }
  const healthShare=Number(values.healthShare);
  return <form className="config-form scoring-form" onSubmit={save}>
    <div className="field-pair"><label>Version<input name="version" required placeholder={props.placeholder}/></label><label>Why this change<input name="rationale" required maxLength={2000}/></label></div>
    <fieldset><legend>Marker weights <span className={total(values)==="100"?"weight-total is-ok":"weight-total"}>{total(values)}% of 100%</span></legend><div className="weight-grid">{formMarkers.map(marker=><label key={marker}>{formMarkerLabels[marker]}<span className="input-suffix"><input inputMode="decimal" value={values.weights[marker]} onChange={event=>setWeight(marker,event.target.value)} aria-label={`${formMarkerLabels[marker]} weight`}/>%</span><span className="required-toggle"><input type="checkbox" checked={values.requiredMarkers.includes(marker)} onChange={()=>toggleRequired(marker)}/> required to be ranked</span></label>)}</div><small>A weight of 0 leaves the marker out of the season.</small></fieldset>
    <div className="field-pair"><label>Markers needed to be ranked<input type="number" min={1} max={6} value={values.minimumMarkers} onChange={event=>setValues(current=>({...current,minimumMarkers:event.target.value}))}/></label><label>Current health share of the overall score<span className="input-suffix"><input inputMode="decimal" value={values.healthShare} onChange={event=>setValues(current=>({...current,healthShare:event.target.value}))}/>%</span><small>Improvement gets the rest: {Number.isFinite(healthShare)?`${new Decimal(100).minus(values.healthShare||"0").toString()}%`:"—"}</small></label></div>
    <div className="field-pair"><label>Maintenance credit<span className="input-suffix"><input inputMode="decimal" value={values.maintenanceCredit} onChange={event=>setValues(current=>({...current,maintenanceCredit:event.target.value}))}/>points</span><small>Improvement points for staying in the healthy range</small></label><label>Progress formula<select value={values.progressMode} onChange={event=>setValues(current=>({...current,progressMode:event.target.value as ScoringFormValues["progressMode"]}))}>{progressModes.map(mode=><option key={mode.value} value={mode.value}>{mode.label}</option>)}</select></label><label>Progress gap<span className="input-suffix"><input inputMode="decimal" value={values.progressGap} onChange={event=>setValues(current=>({...current,progressGap:event.target.value}))}/>points</span><small>Smallest gap to 100 used for progress, which caps how fast improvement points grow</small></label></div>
    <fieldset><legend>Evidence rules</legend><div className="evidence-grid">{evidenceRows.map(row=><div className="field-pair" key={row}><label>{evidenceRowLabels[row]} window<span className="input-suffix"><input type="number" min={7} max={180} value={values.evidence[row].windowDays} onChange={event=>setEvidence(row,"windowDays",event.target.value)}/>days</span></label><label>Minimum readings<input type="number" min={1} value={values.evidence[row].minimumReadings} onChange={event=>setEvidence(row,"minimumReadings",event.target.value)}/></label></div>)}<label>Waist maximum spread<span className="input-suffix"><input inputMode="decimal" value={values.waistMaximumSpreadCm} onChange={event=>setValues(current=>({...current,waistMaximumSpreadCm:event.target.value}))}/>cm</span></label></div><small>Evidence counts for a marker only inside its scoring window, ending on the day of each update. A wearable&apos;s 30-day resting heart rate average counts on its own. These rules freeze with the configuration.</small></fieldset>
    <details><summary>Advanced: other settings (JSON)</summary><textarea value={advanced} onChange={event=>setAdvanced(event.target.value)} rows={14} spellCheck={false} aria-label="Other settings JSON"/></details>
    {problems.length>0&&<ul className="form-problems" aria-live="polite">{problems.map(problem=><li key={problem}>{problem}</li>)}</ul>}
    {error&&<p className="form-problems" role="alert">{error}</p>}
    <button className="button primary" disabled={props.pending||problems.length>0}>Save as draft</button>
  </form>;
}
