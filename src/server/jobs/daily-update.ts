import "server-only";

import { and, asc, eq, gte, inArray, isNull, like, or } from "drizzle-orm";

import { expiriesFromTrace } from "@/domain/scheduling/expiry-notices";
import { dailyUpdateDate, FINAL_RUN_CATCH_UP_DAYS, whatsDue, type Due, type DueNotice, type DueSeason, type OpenNotice } from "@/domain/scheduling/whats-due";
import { db } from "@/server/db";
import { user } from "@/server/db/auth-schema";
import { competesIn } from "@/server/db/competing";
import { calculationRuns, outbox, participantNotices, participants, publications, scoreSnapshots, seasons } from "@/server/db/schema";
import { env } from "@/server/env";
import { expiryWarningNotification } from "@/server/notifications/expiry-warning";
import { queueScheduledCalculation } from "@/server/services/request-calculation";
import { DAY_MS } from "@/domain/dates";

/** How often the background worker asks what's due. Deduplication keys make extra checks harmless. */
export const DAILY_UPDATE_CHECK_MS = 60_000;

/**
 * Marker expiry dates from each active season's published standings, for participants still competing in that
 * season, with the email address a warning goes to.
 */
async function latestExpiries(seasonIds: string[]) {
  if (!seasonIds.length) return { expiries: [], emails: new Map<string, string>() };
  // The published run, not merely the latest completed one: notices must match the standings participants can see.
  const latestRuns = await db.select({ runId: publications.runId, seasonId: seasons.id }).from(seasons)
    .innerJoin(publications, eq(publications.id, seasons.currentPublicationId))
    .where(and(inArray(seasons.id, seasonIds), eq(publications.state, "published")));
  if (!latestRuns.length) return { expiries: [], emails: new Map<string, string>() };
  const rows = await db.select({ runId: scoreSnapshots.runId, participantId: scoreSnapshots.participantId, trace: scoreSnapshots.trace, email: user.email }).from(scoreSnapshots)
    .innerJoin(participants, eq(participants.id, scoreSnapshots.participantId))
    .innerJoin(calculationRuns, eq(calculationRuns.id, scoreSnapshots.runId))
    .innerJoin(user, eq(user.id, participants.userId))
    .where(and(inArray(scoreSnapshots.runId, latestRuns.map((run) => run.runId)), competesIn(calculationRuns.seasonId, scoreSnapshots.participantId)));
  const seasonOf = new Map(latestRuns.map((run) => [run.runId, run.seasonId]));
  return {
    expiries: rows.flatMap((row) => expiriesFromTrace(row.trace, { participantId: row.participantId, seasonId: seasonOf.get(row.runId)! })),
    emails: new Map(rows.map((row) => [row.participantId, row.email])),
  };
}

/** Stores one notice and, for a warning, enqueues its privacy-safe email. Both are deduplicated, so repeats do nothing. */
async function createNotice(notice: DueNotice, email: string | undefined, simulation: boolean): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [created] = await tx.insert(participantNotices).values({ participantId: notice.participantId, seasonId: notice.seasonId, kind: notice.kind, marker: notice.marker, expiresOn: notice.expiresOn, deduplicationKey: notice.key })
      .onConflictDoNothing({ target: participantNotices.deduplicationKey }).returning({ id: participantNotices.id });
    if (!created) return false;
    if (notice.kind === "warning" && email) {
      const message = expiryWarningNotification({ simulation });
      await tx.insert(outbox).values({ type: "expiry_warning", recipientEmail: email, subject: message.subject, textBody: message.textBody, deduplicationKey: `expiry-warning:${created.id}` })
        .onConflictDoNothing({ target: outbox.deduplicationKey });
    }
    return true;
  });
}

/**
 * The daily trigger: asks "what's due" and carries out the answer. Runs go onto the existing calculation queue (and
 * publish themselves when they complete); expiry notices are stored for the app, and each warning enqueues one email. A warning stays open while its marker is at risk, so a participant is emailed once per at-risk period, not once per new reading.
 * A trigger that fires twice does nothing extra, because each due run's and notice's key is already recorded.
 * `scope.groupId` limits the run to one group's seasons, so tests and the synthetic seed sharing the local database leave other groups alone.
 */
export async function runDailyUpdateOnce(now = new Date(), scope: { groupId?: string } = {}): Promise<{ due: Due; queued: number; notified: number; failed: number }> {
  const modes = env.OFFICIAL_ACTIVATION_ENABLED ? (["simulation", "official"] as const) : (["simulation"] as const);
  // Recently ended seasons are included so one ended on its last day still gets its final run; whatsDue decides.
  const recentlyEnded = new Date(now.getTime() - (FINAL_RUN_CATCH_UP_DAYS + 1) * DAY_MS).toISOString().slice(0, 10);
  const candidateSeasons = await db.select({ seasonId: seasons.id, groupId: seasons.groupId, baselineEndsOn: seasons.baselineEndsOn, endsOn: seasons.endsOn, state: seasons.state, endedAt: seasons.endedAt, mode: seasons.mode })
    .from(seasons).where(and(inArray(seasons.mode, [...modes]), scope.groupId ? eq(seasons.groupId, scope.groupId) : undefined, or(eq(seasons.state, "active"), and(eq(seasons.state, "ended"), gte(seasons.endsOn, recentlyEnded)))));
  if (!candidateSeasons.length) return { due: { runs: [], notices: [], updatedNotices: [], resolvedNoticeIds: [] }, queued: 0, notified: 0, failed: 0 };
  const seasonIds = candidateSeasons.map((season) => season.seasonId);
  const simulationSeasonIds = new Set(candidateSeasons.filter((season) => season.mode === "simulation").map((season) => season.seasonId));
  const activeSeasonIds = candidateSeasons.filter((season) => season.state === "active").map((season) => season.seasonId);
  const scheduled = await db.select({ seasonId: calculationRuns.seasonId, key: calculationRuns.idempotencyKey }).from(calculationRuns)
    .where(and(inArray(calculationRuns.seasonId, seasonIds), like(calculationRuns.idempotencyKey, "scheduled-calculation:%")));
  const dueSeasons: DueSeason[] = candidateSeasons.map((season) => ({
    seasonId: season.seasonId,
    groupId: season.groupId,
    endedOn: season.state === "ended" && season.endedAt ? dailyUpdateDate(season.endedAt) : null,
    baselineEndsOn: String(season.baselineEndsOn),
    endsOn: String(season.endsOn),
    queuedRunKeys: scheduled.filter((run) => run.seasonId === season.seasonId).map((run) => run.key),
  }));
  const { expiries, emails } = await latestExpiries(activeSeasonIds);
  const participantIds = [...new Set(expiries.map((expiry) => expiry.participantId))];
  const openNotices = participantIds.length
    ? (await db.select({ id: participantNotices.id, participantId: participantNotices.participantId, marker: participantNotices.marker, kind: participantNotices.kind, expiresOn: participantNotices.expiresOn })
      .from(participantNotices).where(and(inArray(participantNotices.participantId, participantIds), isNull(participantNotices.resolvedAt)))
      .orderBy(asc(participantNotices.createdAt), asc(participantNotices.id)))
      .flatMap((row): OpenNotice[] => { const kind = row.kind; return kind === "warning" || kind === "expired" ? [{ ...row, kind, expiresOn: String(row.expiresOn) }] : []; })
    : [];
  const due = whatsDue({ now, seasons: dueSeasons, expiries, openNotices });
  let queued = 0;
  let notified = 0;
  let failed = 0;
  for (const run of due.runs) {
    // One season's problem (for example an unfrozen configuration) must not hold up the others.
    try {
      await queueScheduledCalculation(run, now);
      queued += 1;
    } catch {
      failed += 1;
    }
  }
  // Close and move notices before raising new ones, so an expired notice never sits beside the warning it replaces.
  try {
    if (due.resolvedNoticeIds.length) {
      await db.update(participantNotices).set({ resolvedAt: now }).where(and(inArray(participantNotices.id, due.resolvedNoticeIds), isNull(participantNotices.resolvedAt)));
    }
    for (const update of due.updatedNotices) {
      await db.update(participantNotices).set({ expiresOn: update.expiresOn }).where(and(eq(participantNotices.id, update.id), isNull(participantNotices.resolvedAt)));
    }
  } catch {
    failed += 1;
  }
  for (const notice of due.notices) {
    try {
      if (await createNotice(notice, emails.get(notice.participantId), simulationSeasonIds.has(notice.seasonId))) notified += 1;
    } catch {
      failed += 1;
    }
  }
  return { due, queued, notified, failed };
}
