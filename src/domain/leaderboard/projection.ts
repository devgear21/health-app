import { verifiedMarkers } from "@/domain/evidence/verification";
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
export type LeaderboardScores = Record<BoardKey, string>;
/** One participant's row: all three board scores, with the rank and movement of the board the table is ordered by. */
export type LeaderboardRow = {
  participantId: string; alias: string; hasPhoto: boolean; scores: LeaderboardScores; rank: number; rankMovement: number | null;
  /** Set only for an Incomplete participant, ranked on fewer than all active markers. */
  coverage: { covered: number; active: number } | null;
  /** For an Incomplete participant, which markers expired, e.g. "HbA1c expired"; never a value. */
  expired: string | null;
  /** How many scored markers rest entirely on verified readings. */
  verification: { verified: number; scored: number };
  markerScores: Partial<Record<MarkerKey, string>> | null;
};
export type UnrankedRow = { participantId: string; alias: string; hasPhoto: boolean; reason: string };

const scoreField = { overall: "overallScore", health: "healthScore", improvement: "improvementScore" } as const;
const rankField = { overall: "overallRank", health: "healthRank", improvement: "improvementRank" } as const;
const markerNames: Record<MarkerKey, string> = { vo2: "VO₂ max", waist_height: "waist-to-height", hba1c: "HbA1c", resting_heart_rate: "resting heart rate", body_fat: "body fat", sleep: "sleep" };

type TraceSummary = { markers?: unknown; coveredMarkers?: unknown; missingMarkers?: unknown; reasons?: unknown };
const asTrace = (trace: unknown): TraceSummary | null => (trace && typeof trace === "object" && !Array.isArray(trace) ? (trace as TraceSummary) : null);
const markerList = (value: unknown): MarkerKey[] => (Array.isArray(value) ? value.filter((marker): marker is MarkerKey => typeof marker === "string" && marker in markerNames) : []);
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function visibleMarkerScores(snapshot: LeaderboardSnapshot, preset: LeaderboardParticipant["privacyPreset"]): Partial<Record<MarkerKey, string>> | null {
  const markers = asTrace(snapshot.trace)?.markers;
  if (preset === "score_rank" || !markers || typeof markers !== "object" || Array.isArray(markers)) return null;
  const result: Partial<Record<MarkerKey, string>> = {};
  for (const marker of Object.keys(markerNames) as MarkerKey[]) {
    const entry = (markers as Record<string, unknown>)[marker];
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const value = (entry as { currentScore?: unknown }).currentScore;
      if (typeof value === "string") result[marker] = value;
    }
  }
  return result;
}

function coverageOf(snapshot: LeaderboardSnapshot): LeaderboardRow["coverage"] {
  const trace = asTrace(snapshot.trace);
  const covered = markerList(trace?.coveredMarkers).length;
  const missing = markerList(trace?.missingMarkers).length;
  return missing ? { covered, active: covered + missing } : null;
}

function verificationOf(snapshot: LeaderboardSnapshot, verifiedIds: ReadonlySet<string> = new Set()): LeaderboardRow["verification"] {
  const { verified, scored } = verifiedMarkers(snapshot.trace, verifiedIds);
  return { verified: verified.length, scored };
}

const reasonsOf = (trace: unknown): string[] => {
  const reasons = asTrace(trace)?.reasons;
  return Array.isArray(reasons) ? reasons.filter((reason): reason is string => typeof reason === "string") : [];
};

/** Markers whose evidence has left its scoring window, from reasons like `hba1c:hba1c_evidence_expired`. */
function expiredMarkers(reasons: string[]): MarkerKey[] {
  return [...new Set(reasons.flatMap((reason) => reason.match(/^([a-z_0-9]+):\1_evidence_expired$/)?.[1] ?? []))].filter((marker): marker is MarkerKey => marker in markerNames);
}

/** "HbA1c expired", naming only the marker, never its value; null when nothing expired. */
function expiredNote(trace: unknown): string | null {
  const expired = expiredMarkers(reasonsOf(trace));
  return expired.length ? `${joinNames(expired)} expired` : null;
}

/** A short, plain explanation of why a participant has no rank, for showing to other participants. */
export function unrankedReason(trace: unknown): string {
  const summary = asTrace(trace);
  const reasons = reasonsOf(trace);
  if (reasons.includes("health_data_consent_withdrawn")) return "Not sharing health data";
  const expired = expiredMarkers(reasons);
  const withExpired = (needs: string | null) => [needs, expiredNote(trace)].filter(Boolean).join(" · ");
  const required = reasons.flatMap((reason) => reason.match(/^coverage:required_marker_missing:(.+)$/)?.[1] ?? []).filter((marker): marker is MarkerKey => marker in markerNames);
  if (required.length) {
    const needed = required.filter((marker) => !expired.includes(marker));
    return withExpired(needed.length ? `Needs ${joinNames(needed)}` : null);
  }
  const shortfall = reasons.map((reason) => reason.match(/^coverage:below_minimum:(\d+)_of_(\d+)$/)).find(Boolean);
  if (shortfall) {
    const needed = Number(shortfall[2]) - Number(shortfall[1]);
    return withExpired(`Needs ${needed} more marker${needed === 1 ? "" : "s"}`);
  }
  const missing = markerList(summary?.missingMarkers).filter((marker) => !expired.includes(marker));
  return withExpired(missing.length ? `Needs ${joinNames(missing)}` : null) || "Waiting on readings";
}

function joinNames(markers: MarkerKey[]): string {
  const names = markers.map((marker) => markerNames[marker]);
  return capitalise(names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!);
}

export function buildLeaderboardTable(input: { participants: LeaderboardParticipant[]; current: LeaderboardSnapshot[]; previous?: LeaderboardSnapshot[]; verifiedMeasurementIds?: ReadonlySet<string> }, orderBy: BoardKey = "overall") {
  const participantById = new Map(input.participants.map((participant) => [participant.id, participant]));
  const previousById = new Map((input.previous ?? []).map((snapshot) => [snapshot.participantId, snapshot]));
  const rankKey = rankField[orderBy];
  const ranked = input.current.flatMap((snapshot): LeaderboardRow[] => {
    const participant = participantById.get(snapshot.participantId);
    const rank = snapshot[rankKey];
    const [overall, health, improvement] = [snapshot[scoreField.overall], snapshot[scoreField.health], snapshot[scoreField.improvement]];
    if (!participant || snapshot.eligibility !== "eligible" || rank === null || overall === null || health === null || improvement === null) return [];
    const previousRank = previousById.get(snapshot.participantId)?.[rankKey] ?? null;
    return [{
      participantId: participant.id, alias: participant.alias, hasPhoto: Boolean(participant.hasPhoto), scores: { overall, health, improvement },
      rank, rankMovement: previousRank === null ? null : previousRank - rank, coverage: coverageOf(snapshot), expired: expiredNote(snapshot.trace), verification: verificationOf(snapshot, input.verifiedMeasurementIds), markerScores: visibleMarkerScores(snapshot, participant.privacyPreset),
    }];
  }).sort((left, right) => left.rank - right.rank || new Decimal(right.scores[orderBy]).cmp(left.scores[orderBy]) || left.participantId.localeCompare(right.participantId));
  const unranked: UnrankedRow[] = input.current.flatMap((snapshot) => {
    const participant = participantById.get(snapshot.participantId);
    if (!participant || ranked.some((row) => row.participantId === participant.id)) return [];
    return [{ participantId: participant.id, alias: participant.alias, hasPhoto: Boolean(participant.hasPhoto), reason: unrankedReason(snapshot.trace) }];
  }).sort((left, right) => left.alias.localeCompare(right.alias) || left.participantId.localeCompare(right.participantId));
  return { ranked, unranked };
}

export type PublicationState = "published" | "superseded" | "unpublished";
/**
 * The publications that make up a season's standings history: the current one and every one it superseded. Each daily
 * update supersedes the one before, so superseded publications are the history. Withdrawn (unpublished) ones are not.
 */
export const standingsHistoryStates = ["published", "superseded"] as const satisfies readonly PublicationState[];
const inStandingsHistory = (state: PublicationState | undefined) => state === undefined || (standingsHistoryStates as readonly PublicationState[]).includes(state);

type PublishedRun = { runId: string; publishedAt: Date; state?: PublicationState };
const DAY_MS = 86_400_000;
const utcDay = (time: Date) => time.toISOString().slice(0, 10);

/**
 * The publication rank movement is measured against ("this week"): the latest one published on or before the day seven
 * days before `current`, or the earliest earlier publication when the season has fewer than seven days of them.
 * Withdrawn publications are never compared against.
 */
export function comparisonPublication<T extends PublishedRun>(history: readonly T[], current: PublishedRun): T | null {
  const earlier = history.filter((publication) => inStandingsHistory(publication.state) && publication.runId !== current.runId && publication.publishedAt < current.publishedAt)
    .sort((left, right) => left.publishedAt.getTime() - right.publishedAt.getTime());
  const weekAgo = utcDay(new Date(current.publishedAt.getTime() - 7 * DAY_MS));
  return earlier.filter((publication) => utcDay(publication.publishedAt) <= weekAgo).at(-1) ?? earlier[0] ?? null;
}

function zoned(time: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(time).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** "Updated today at 02:05", "Updated yesterday at 02:05" or "Updated 14 Nov at 02:05", in the viewer's time zone. */
export function lastUpdated(publishedAt: Date, now: Date, timeZone = "Europe/London"): string {
  let zone = timeZone;
  try { new Intl.DateTimeFormat("en-GB", { timeZone: zone }); } catch { zone = "UTC"; }
  const published = zoned(publishedAt, zone);
  const today = zoned(now, zone).day;
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
  const day = published.day === today ? "today" : published.day === yesterday ? "yesterday"
    : new Date(`${published.day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `Updated ${day} at ${published.time}`;
}

export function displayScore(score: string): string {
  return new Decimal(score).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);
}
