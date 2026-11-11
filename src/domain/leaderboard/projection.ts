import type { MarkerKey } from "@/domain/policies/config";
import { Decimal } from "@/domain/scoring/decimal";

export type LeaderboardParticipant = { id: string; alias: string; privacyPreset: "score_rank" | "marker_scores" | "approved_measurements"; hasPhoto?: boolean };
export type LeaderboardSnapshot = {
  participantId: string;
  eligibility: string;
  healthScore: string | null;
  improvementScore: string | null;
  overallScore: string | null;
  healthRank: number | null;
  improvementRank: number | null;
  overallRank: number | null;
  trace: unknown;
  reasonCodes: unknown;
};
export type BoardKey = "overall" | "health" | "improvement";
export type LeaderboardRow = { participantId: string; alias: string; hasPhoto: boolean; score: string; rank: number; rankMovement: number | null; markerScores: Partial<Record<MarkerKey, string>> | null };
export type ProvisionalRow = { participantId: string; alias: string; status: "provisional"; reasonCount: number };

const scoreField = { overall: "overallScore", health: "healthScore", improvement: "improvementScore" } as const;
const rankField = { overall: "overallRank", health: "healthRank", improvement: "improvementRank" } as const;

function visibleMarkerScores(snapshot: LeaderboardSnapshot, preset: LeaderboardParticipant["privacyPreset"]): Partial<Record<MarkerKey, string>> | null {
  if (preset === "score_rank" || !snapshot.trace || typeof snapshot.trace !== "object") return null;
  const markers = (snapshot.trace as { markers?: unknown }).markers;
  if (!markers || typeof markers !== "object" || Array.isArray(markers)) return null;
  const result: Partial<Record<MarkerKey, string>> = {};
  for (const marker of ["vo2", "waist_height", "hba1c", "blood_pressure", "body_fat", "sleep"] as const) {
    const entry = (markers as Record<string, unknown>)[marker];
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const value = (entry as { currentScore?: unknown }).currentScore;
      if (typeof value === "string") result[marker] = value;
    }
  }
  return result;
}

export function buildLeaderboardProjection(input: { participants: LeaderboardParticipant[]; current: LeaderboardSnapshot[]; previous?: LeaderboardSnapshot[] }) {
  const participantById = new Map(input.participants.map((participant) => [participant.id, participant]));
  const previousById = new Map((input.previous ?? []).map((snapshot) => [snapshot.participantId, snapshot]));
  const boards = Object.fromEntries((["overall", "health", "improvement"] as BoardKey[]).map((board) => {
    const scoreKey = scoreField[board];
    const rankKey = rankField[board];
    const rows = input.current.flatMap((snapshot): LeaderboardRow[] => {
      const participant = participantById.get(snapshot.participantId);
      const score = snapshot[scoreKey];
      const rank = snapshot[rankKey];
      if (!participant || snapshot.eligibility !== "eligible" || score === null || rank === null) return [];
      const previousRank = previousById.get(snapshot.participantId)?.[rankKey] ?? null;
      return [{ participantId: participant.id, alias: participant.alias, hasPhoto: Boolean(participant.hasPhoto), score, rank, rankMovement: previousRank === null ? null : previousRank - rank, markerScores: visibleMarkerScores(snapshot, participant.privacyPreset) }];
    }).sort((left, right) => left.rank - right.rank || new Decimal(right.score).cmp(left.score) || left.participantId.localeCompare(right.participantId));
    return [board, rows];
  })) as Record<BoardKey, LeaderboardRow[]>;
  const provisional: ProvisionalRow[] = input.current.flatMap((snapshot) => {
    const participant = participantById.get(snapshot.participantId);
    if (!participant || snapshot.eligibility === "eligible") return [];
    return [{ participantId: participant.id, alias: participant.alias, status: "provisional" as const, reasonCount: Array.isArray(snapshot.reasonCodes) ? snapshot.reasonCodes.length : 0 }];
  }).sort((left, right) => left.alias.localeCompare(right.alias) || left.participantId.localeCompare(right.participantId));
  return { boards, provisional };
}

export function displayScore(score: string): string {
  return new Decimal(score).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);
}
