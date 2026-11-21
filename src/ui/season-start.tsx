import Link from "next/link";

import type { SeasonStart } from "@/server/services/season-start";
import { Icon } from "@/ui/icons";

const markerLabels = { vo2: "VO₂ max", waist_height: "Waist-to-height", hba1c: "HbA1c", resting_heart_rate: "Resting heart rate", body_fat: "Body fat", sleep: "Sleep" } as const;
const longDate = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** The "Season starting" state shown before the baseline window closes, with the viewer's baseline checklist when they have one. */
export function SeasonStarting({ start }: { start: SeasonStart }) {
  return <section className="panel season-starting" aria-labelledby="season-starting-title">
    <h2 id="season-starting-title">Season starting</h2>
    <p>{start.seasonName}: record your baseline readings by {longDate(start.baselineEndsOn)}. Live standings start on {longDate(start.liveFrom)} and then update every day.</p>
    {start.checklist && <ul className="baseline-checklist">{start.checklist.map((item) => <li key={item.marker} className={item.done ? "is-done" : ""}>
      <strong>{markerLabels[item.marker]}</strong>
      <span>{item.done ? <><Icon name="verified" size={14} />Ready</> : `Needs ${item.needs!.charAt(0).toLowerCase()}${item.needs!.slice(1)}`}</span>
    </li>)}</ul>}
    {start.checklist && <div className="actions"><Link className="button primary" href="/measurements/new">Add a reading</Link></div>}
  </section>;
}
