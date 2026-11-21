import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { scoringRulesInput } from "@/contracts/seasons";
import { baselineChecklist, seasonStarting, type ChecklistItem } from "@/domain/dashboard/season-start";
import { countsTowardScore } from "@/domain/evidence/review-policy";
import type { MarkerKey } from "@/domain/policies/config";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";
import { db } from "@/server/db";
import { scoringConfigs, seasons } from "@/server/db/schema";

export type SeasonStart = { seasonName: string; baselineEndsOn: string; liveFrom: string; checklist: ChecklistItem[] | null };

const markerOrder: MarkerKey[] = ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"];

/**
 * The group's active season while its baseline window is still open, with the participant's checklist of what each marker
 * still needs for a baseline (none when there is no participant). Null once the baseline window has closed.
 */
export async function seasonStartFor(groupId: string, participantId: string | null, now = new Date()): Promise<SeasonStart | null> {
  const [season] = await db.select({ name: seasons.name, baselineEndsOn: seasons.baselineEndsOn, rules: scoringConfigs.rules }).from(seasons)
    .innerJoin(scoringConfigs, eq(scoringConfigs.id, seasons.configId))
    .where(and(eq(seasons.groupId, groupId), eq(seasons.state, "active"))).orderBy(desc(seasons.startsOn)).limit(1);
  const today = now.toISOString().slice(0, 10);
  if (!season || !seasonStarting({ baselineEndsOn: season.baselineEndsOn, today })) return null;
  const liveFrom = new Date(Date.parse(`${season.baselineEndsOn}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (!participantId) return { seasonName: season.name, baselineEndsOn: season.baselineEndsOn, liveFrom, checklist: null };
  const parsed = scoringRulesInput.safeParse(season.rules);
  const activeMarkers = parsed.success ? markerOrder.filter((marker) => parsed.data.activeMarkers.includes(marker)) : markerOrder;
  const readings = await db.execute<{ marker: string; method: string; captured_at: string | Date; decision: string | null; intake_flags: unknown }>(sql`
    select m.marker, m.method, m.captured_at, m.intake_flags, review.decision
    from measurements m
    left join lateral (
      select er.decision from evidence_reviews er where er.measurement_id = m.id order by er.created_at desc, er.id desc limit 1
    ) review on true
    where m.participant_id = ${participantId}::uuid
      and not exists (select 1 from measurements successor where successor.supersedes_id = m.id)
  `);
  const counting = readings.rows
    .filter((row) => countsTowardScore({ latestDecision: row.decision, flags: Array.isArray(row.intake_flags) ? row.intake_flags.map(String) : [] }))
    .map((row) => ({ marker: row.marker, method: row.method, capturedAt: new Date(row.captured_at).toISOString() }));
  const checklist = baselineChecklist({ activeMarkers, evidenceRules: parsed.success ? parsed.data.evidenceRules : defaultEvidenceRules(), baselineEndsOn: season.baselineEndsOn, readings: counting });
  return { seasonName: season.name, baselineEndsOn: season.baselineEndsOn, liveFrom, checklist };
}
