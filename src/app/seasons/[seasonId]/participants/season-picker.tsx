"use client";

import { useRouter } from "next/navigation";

import type { SeasonOption } from "@/domain/rosters/participants-view";

/** Switches the Season Participants view to another of the competition's seasons. */
export function SeasonPicker({ seasons, current }: { seasons: SeasonOption[]; current: string }) {
  const router = useRouter();
  return <label className="season-picker"><span className="sr-only">Season</span>
    <select value={current} onChange={(event) => router.push(`/seasons/${event.target.value}/participants`)}>
      {seasons.map((season) => <option key={season.id} value={season.id}>{season.simulation ? `${season.name} (simulation)` : season.name}</option>)}
    </select>
  </label>;
}
