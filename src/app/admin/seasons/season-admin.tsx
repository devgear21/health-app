"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";

import { ScoringConfigForm } from "./scoring-config-form";

type Config = { id:string; version:string; state:string; activation:string; frozenAt:string|null; effectiveFrom:string|null; createdAt:string };
type Season = { id:string; name:string; mode:string; state:string; configId:string; configVersion:string; startsOn:string; endsOn:string; baselineStartsOn:string; baselineEndsOn:string; currentPublicationId:string|null; activatedAt:string|null };
type Run = { id:string; seasonId:string; state:string; cutoffAt:string; configVersion:string; engineVersion:string; createdAt:string; completedAt:string|null };
type Publication = { id:string; seasonId:string; runId:string; sequence:number; state:string; manifestHash:string; reason:string; publishedAt:string; unpublishedAt:string|null };

const defaultRules = (official:boolean):Record<string,unknown> => ({
  activation:official?"official":"simulation_only", activationAllowed:official,
  weights:{vo2:"25",waist_height:"20",hba1c:"15",resting_heart_rate:"15",body_fat:"15",sleep:"10"},
  activeMarkers:["vo2","waist_height","hba1c","resting_heart_rate","body_fat","sleep"], minimumMarkers:5, requiredMarkers:["vo2"], healthShare:"70", improvementShare:"30",
  progressMode:"protected", progressGap:"20", maintenanceCredit:"25", referenceVersion:official?"brief-v1":"synthetic-ref-v1", lateEntryRule:"unranked",
  evidencePolicy:{sleepMode:"combined"}, evidenceRules:defaultEvidenceRules(),
  healthyBands:{vo2:{minimum:"80"},waist_height:{minimum:"80"},hba1c:{minimum:"80"},resting_heart_rate:{minimum:"80"},body_fat:{minimum:"80"},sleep:{minimum:"80"}},
});

export function SeasonAdmin(props:{groupId:string;groupName:string;roles:string[];officialEnabled:boolean;latestRules:Record<string,unknown>|null;configs:Config[];seasons:Season[];runs:Run[];publications:Publication[]}) {
  const [message,setMessage]=useState(props.officialEnabled?"Official seasons are on. Approve a draft configuration before freezing it; every action is audited.":"Official activation and publication remain disabled. Simulation actions are audited.");
  const [pending,setPending]=useState("");
  const router=useRouter();
  async function request(path:string, method:string, body:unknown, label:string) {
    setPending(label); setMessage("");
    const response=await fetch(path,{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
    const result=await response.json().catch(()=>({error:"invalid_response"})) as {error?:string};
    setPending("");
    if(!response.ok){setMessage(`Action failed: ${result.error?.replaceAll("_"," ") ?? "unknown error"}.`);return false;}
    setMessage(`${label} recorded successfully.`); router.refresh(); return true;
  }
  async function createConfig(input:{version:string;rationale:string;rules:Record<string,unknown>}){return request(`/api/admin/groups/${props.groupId}/scoring-configs`,"POST",input,"Configuration draft");}
  async function createSeason(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;const data=Object.fromEntries(new FormData(form));if(await request(`/api/admin/groups/${props.groupId}/seasons`,"POST",data,"Season draft"))form.reset();}
  async function approveAndFreeze(id:string){const reason=window.prompt("Why approve and freeze this configuration?");if(!reason)return;if(await request(`/api/admin/groups/${props.groupId}/scoring-configs/${id}/approve`,"POST",{reason},"Configuration approval"))await request(`/api/admin/groups/${props.groupId}/scoring-configs/${id}/freeze`,"POST",{reason,effectiveFrom:new Date().toISOString()},"Configuration approval and freeze");}
  async function freeze(id:string){const reason=window.prompt("Freeze reason");const effectiveFrom=window.prompt("Effective instant (ISO 8601)",new Date().toISOString());if(reason&&effectiveFrom)await request(`/api/admin/groups/${props.groupId}/scoring-configs/${id}/freeze`,"POST",{reason,effectiveFrom:new Date(effectiveFrom).toISOString()},"Configuration freeze");}
  async function activate(id:string){const reason=window.prompt("Activation reason");if(reason)await request(`/api/admin/groups/${props.groupId}/seasons/${id}/activate`,"POST",{reason},"Season activation");}
  async function calculate(id:string){const raw=window.prompt("Evidence cutoff (ISO 8601)",new Date().toISOString());if(raw)await request(`/api/admin/groups/${props.groupId}/seasons/${id}/calculations`,"POST",{cutoffAt:new Date(raw).toISOString()},"Calculation request");}
  async function endSeason(id:string){const reason=window.prompt("Reason for ending this season");if(reason)await request(`/api/admin/groups/${props.groupId}/seasons/${id}/end`,"POST",{reason},"Season end");}
  async function publish(seasonId:string,runId:string){const reason=window.prompt("Publication or replacement reason");if(reason)await request(`/api/admin/groups/${props.groupId}/seasons/${seasonId}/publications`,"POST",{runId,reason},"Publication");}
  async function unpublish(seasonId:string,publicationId:string){const reason=window.prompt("Unpublication reason");if(reason)await request(`/api/admin/groups/${props.groupId}/seasons/${seasonId}/publications/${publicationId}`,"DELETE",{reason},"Unpublication");}
  const isAdmin=props.roles.includes("competition_admin"), isOwner=props.roles.includes("product_owner");
  return <main className="admin-shell season-admin"><header className="admin-header"><div><h1>Seasons</h1><p className="meta">{props.groupName}</p><p className="lede">Scoring rules, season dates, calculation runs and publishing.</p></div></header><p className="notice" aria-live="polite">{message}</p>
    <div className="season-layout"><section className="panel"><div className="section-heading"><div><h2>Configurations</h2></div><span className="count">{props.configs.length}</span></div>{isAdmin||isOwner?<ScoringConfigForm startingRules={{...defaultRules(props.officialEnabled),...props.latestRules}} pending={Boolean(pending)} onSave={createConfig} placeholder={props.officialEnabled?"season-1":"simulation-v2"}/>:null}<div className="operation-list">{props.configs.map(config=><article key={config.id}><div><strong>{config.version}</strong><small>{config.activation.replaceAll("_"," ")} · created {new Date(config.createdAt).toLocaleDateString()}</small></div><span className={`status ${config.state}`}>{config.state}</span><div className="row-actions">{config.state==="draft"&&isOwner&&<button className="text-button" onClick={()=>approveAndFreeze(config.id)}>Approve &amp; freeze</button>}{config.state==="draft"&&isAdmin&&!isOwner&&<button className="text-button" onClick={()=>freeze(config.id)}>Freeze</button>}</div></article>)}</div></section>
    <section className="panel"><div className="section-heading"><div><h2>New season</h2></div></div>{isAdmin||isOwner?<form className="season-form" onSubmit={createSeason}><label>Name<input name="name" required/></label><label>Frozen configuration<select name="configId" required><option value="">Select configuration</option>{props.configs.filter(row=>row.state==="frozen").map(row=><option key={row.id} value={row.id}>{row.version}</option>)}</select></label><div className="date-grid"><label>Starts<input name="startsOn" type="date" required/></label><label>Ends<input name="endsOn" type="date" required/></label><label>Baseline starts<input name="baselineStartsOn" type="date" required/></label><label>Baseline ends<input name="baselineEndsOn" type="date" required/></label></div><button className="button primary" disabled={Boolean(pending)}>Create season</button></form>:null}</section></div>
    <section className="season-list" aria-label="Season operations">{props.seasons.map(season=>{const runs=props.runs.filter(run=>run.seasonId===season.id);const publications=props.publications.filter(row=>row.seasonId===season.id);return <article className="panel season-card" key={season.id}><div className="section-heading"><div><h2>{season.name}</h2><p className="meta">{season.mode} · {season.configVersion}</p><p className="season-dates">{season.startsOn} → {season.endsOn} · baseline {season.baselineStartsOn}–{season.baselineEndsOn}</p></div><span className={`status ${season.state}`}>{season.state}</span></div><div className="actions">{season.state==="draft"&&(isAdmin||isOwner)&&<button className="button ghost" onClick={()=>activate(season.id)}>Activate</button>}{season.state==="active"&&isAdmin&&<button className="button primary" onClick={()=>calculate(season.id)}>Queue calculation</button>}{season.state==="active"&&(isAdmin||isOwner)&&<button className="button ghost" onClick={()=>endSeason(season.id)}>End season</button>}</div><div className="run-grid"><div><h3>Calculation runs</h3>{runs.length===0?<p className="empty-state">No runs yet.</p>:runs.map(run=><div className="run-row" key={run.id}><span><strong>{new Date(run.cutoffAt).toLocaleString()}</strong><small>{run.engineVersion} · {run.state}</small></span>{run.state==="completed"&&isAdmin&&!publications.some(row=>row.runId===run.id)&&<button className="text-button" onClick={()=>publish(season.id,run.id)}>Publish</button>}</div>)}</div><div><h3>Publication history</h3>{publications.length===0?<p className="empty-state">Nothing published.</p>:publications.map(publication=><div className="run-row" key={publication.id}><span><strong>Sequence {publication.sequence}</strong><small>{publication.state} · {publication.manifestHash.slice(0,12)}…</small></span>{publication.id===season.currentPublicationId&&isAdmin&&<button className="text-button danger" onClick={()=>unpublish(season.id,publication.id)}>Unpublish</button>}</div>)}</div></div></article>})}{props.seasons.length===0&&<div className="panel empty-state">No seasons configured.</div>}</section></main>;
}
