import type { ProgressBlock } from "@/domain/dashboard/progress";
import type { MarkerKey } from "@/domain/policies/config";

export type PrivacyPreset = "score_rank" | "marker_scores" | "approved_measurements";

/** Everything the app knows about a participant that a peer could ever be shown. Private scoring attributes are never part of it. */
export type PeerProfileSource = {
  alias: string;
  hasPhoto: boolean;
  scores: { overall: string; health: string; improvement: string } | null;
  ranks: { overall: number; health: number; improvement: number } | null;
  movement: number | null;
  /** Category awards and badges; `marker` is set when the recognition reveals a single marker's result. Category awards carry no marker: every ranked participant can hold one whatever their preset. */
  recognitions: Array<{ title: string; marker: MarkerKey | null }>;
  markerScores: Partial<Record<MarkerKey, string>>;
  progress: ProgressBlock[];
};

export type PeerProfile = Omit<PeerProfileSource, "markerScores" | "progress"> & {
  markerScores?: Partial<Record<MarkerKey, string>>;
  progress?: ProgressBlock[];
};

/**
 * What peers may see, by the participant's privacy preset: score and rank only; marker scores too; or their approved
 * measurements as well. Recognitions about a single marker reveal marker-level results, so they need marker scores.
 */
export function projectPeerProfile(source: PeerProfileSource, preset: PrivacyPreset): PeerProfile {
  const minimum: PeerProfile = {
    alias: source.alias, hasPhoto: source.hasPhoto, scores: source.scores, ranks: source.ranks, movement: source.movement,
    recognitions: preset === "score_rank" ? source.recognitions.filter((recognition) => recognition.marker === null) : source.recognitions,
  };
  if (preset === "score_rank") return minimum;
  const markers = { ...minimum, markerScores: source.markerScores };
  if (preset === "marker_scores") return markers;
  return { ...markers, progress: source.progress };
}
