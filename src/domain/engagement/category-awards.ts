import type { MarkerKey } from "@/domain/policies/config";
import { Decimal } from "@/domain/scoring/decimal";

export type CategoryAwardKey = "vo2" | "body_composition" | "waist" | "metabolic" | "sleep" | "most_improved" | "highest_health";
export type CategoryCandidate = { participantId: string; alias: string; healthRank: number | null; improvementRank: number | null; improvementScore: string | null; trace: unknown };
export type CategoryAward = { key: CategoryAwardKey; title: string; winners: Array<{ participantId: string; alias: string }> };
export type ProgressMode = "protected" | "capped" | "original";

/** The brief's seven category awards (§9), in its order. Marker awards go to the biggest progress in that marker. */
const awards: Array<{ key: CategoryAwardKey; title: string } & ({ marker: MarkerKey } | { board: "improvement" | "health" })> = [
  { key: "vo2", title: "Biggest VO₂ Max Improvement", marker: "vo2" },
  { key: "body_composition", title: "Biggest Body Composition Improvement", marker: "body_fat" },
  { key: "waist", title: "Biggest Waist Improvement", marker: "waist_height" },
  { key: "metabolic", title: "Biggest Metabolic Health Improvement", marker: "hba1c" },
  { key: "sleep", title: "Best Sleep/Recovery Improvement", marker: "sleep" },
  { key: "most_improved", title: "Most Improved Overall", board: "improvement" },
  { key: "highest_health", title: "Highest Current Health Score", board: "health" },
];
const progressField = { protected: "protectedProgress", capped: "cappedProgress", original: "originalProgress" } as const;

function markerProgress(trace: unknown, marker: MarkerKey, mode: ProgressMode): string | null {
  const markers = trace && typeof trace === "object" ? (trace as { markers?: unknown }).markers : undefined;
  const entry = markers && typeof markers === "object" && !Array.isArray(markers) ? (markers as Record<string, unknown>)[marker] : undefined;
  const value = entry && typeof entry === "object" ? (entry as Record<string, unknown>)[progressField[mode]] : undefined;
  return typeof value === "string" ? value : null;
}

/**
 * Current holders of each category award. Only participants ranked on Most Improved can hold an improvement award and only
 * those ranked on Current Health can hold Highest Current Health Score. Ties share an award; an award nobody has earned
 * (for example, no progress at all in a marker) is left out.
 */
export function projectCategoryAwards(candidates: CategoryCandidate[], progressMode: ProgressMode = "protected"): CategoryAward[] {
  const ordered = [...candidates].sort((left, right) => left.alias.localeCompare(right.alias) || left.participantId.localeCompare(right.participantId));
  return awards.flatMap((award) => {
    let winners: CategoryCandidate[];
    if ("board" in award) {
      winners = ordered.filter((candidate) => (award.board === "improvement" ? candidate.improvementRank : candidate.healthRank) === 1);
      // Most Improved Overall needs an actual improvement: rank 1 on a board where nobody improved earns nothing.
      if (award.board === "improvement") winners = winners.filter((candidate) => candidate.improvementScore !== null && new Decimal(candidate.improvementScore).gt(0));
    } else {
      const scored = ordered.flatMap((candidate) => {
        const progress = candidate.improvementRank === null ? null : markerProgress(candidate.trace, award.marker, progressMode);
        return progress === null ? [] : [{ candidate, progress: new Decimal(progress) }];
      });
      const best = scored.reduce<Decimal | null>((top, row) => (top === null || row.progress.gt(top) ? row.progress : top), null);
      winners = best !== null && best.gt(0) ? scored.filter((row) => row.progress.eq(best)).map((row) => row.candidate) : [];
    }
    return winners.length ? [{ key: award.key, title: award.title, winners: winners.map(({ participantId, alias }) => ({ participantId, alias })) }] : [];
  });
}

/** The awards one participant currently holds. */
export function awardsHeldBy(categoryAwards: CategoryAward[], participantId: string): CategoryAward[] {
  return categoryAwards.filter((award) => award.winners.some((winner) => winner.participantId === participantId));
}
