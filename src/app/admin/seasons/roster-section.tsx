"use client";

import { useState } from "react";

export type RosterRow = { participantId: string; alias: string; state: string };
export type RosterCandidate = { participantId: string; alias: string };

const stateLabels: Record<string, string> = { awaiting_reply: "Awaiting reply", competing: "Competing", declined: "Declined", left: "Left" };

/** One season's roster for a competition admin: a checklist of members to add, and the roster with each state. */
export function RosterSection(props: {
  seasonEnded: boolean;
  roster: RosterRow[];
  candidates: RosterCandidate[];
  pending: boolean;
  onAdd: (participantIds: string[] | "everyone") => Promise<boolean>;
  onRemove: (participant: RosterRow) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  async function add(ids: string[] | "everyone") { if (await props.onAdd(ids)) setSelected([]); }
  const competing = props.roster.filter((row) => row.state === "competing").length;
  return <div className="roster-section">
    <h3>Roster <small>{competing} competing of {props.roster.length}</small></h3>
    {props.roster.length === 0 ? <p className="empty-state">Nobody is on the roster yet.</p> : <ul className="roster-list">{props.roster.map((row) => <li className="run-row" key={row.participantId}>
      <span><strong>{row.alias}</strong><small>{stateLabels[row.state] ?? row.state}</small></span>
      {!props.seasonEnded && <span className="row-actions">
        {row.state === "left" && <button className="text-button" disabled={props.pending} onClick={() => add([row.participantId])}>Add back</button>}
        <button className="text-button danger" disabled={props.pending} onClick={() => props.onRemove(row)}>Remove</button>
      </span>}
    </li>)}</ul>}
    {!props.seasonEnded && (props.candidates.length === 0 ? <p className="meta">Every member is on the roster.</p> : <fieldset className="roster-candidates">
      <legend>Members not on the roster</legend>
      {props.candidates.map((candidate) => <label key={candidate.participantId}><input type="checkbox" checked={selected.includes(candidate.participantId)} onChange={() => toggle(candidate.participantId)}/> {candidate.alias}</label>)}
      <div className="actions">
        <button className="button primary" disabled={props.pending || selected.length === 0} onClick={() => add(selected)}>Add selected</button>
        <button className="button ghost" disabled={props.pending} onClick={() => add("everyone")}>Add everyone</button>
      </div>
    </fieldset>)}
  </div>;
}
