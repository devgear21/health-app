export type PrivacyPreset = "score_rank" | "marker_scores" | "approved_measurements";

type PrivateProfile = {
  alias: string;
  score: string;
  rank: number;
  markerScores: Record<string, string>;
  approvedMeasurements: Record<string, string>;
  privateScoring: { ageBand: string; referenceCategory: string; heightCm: string };
};

export function projectPeerProfile(profile: PrivateProfile, preset: PrivacyPreset) {
  const minimum = { alias: profile.alias, score: profile.score, rank: profile.rank };
  if (preset === "score_rank") return minimum;
  const markers = { ...minimum, markerScores: profile.markerScores };
  if (preset === "marker_scores") return markers;
  return { ...markers, approvedMeasurements: profile.approvedMeasurements };
}
