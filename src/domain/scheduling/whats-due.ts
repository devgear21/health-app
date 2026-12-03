import { addDays, localDate } from "@/domain/dates";

/**
 * "What's due": the single decision point for the daily update. Given the active seasons, what is already queued and the
 * current time, it says which scheduled work to carry out. It is pure; the daily trigger in the background worker acts on it.
 */

export const DAILY_UPDATE_TIME_ZONE = "Europe/London";
const DAILY_UPDATE_HOUR = 2;

export type DueSeason = {
  seasonId: string;
  groupId: string;
  /** Last day of the baseline window (YYYY-MM-DD); live standings start the day after. */
  baselineEndsOn: string;
  /** The season's last day (YYYY-MM-DD). */
  endsOn: string;
  /** Keys of the scheduled runs already queued or done for this season. */
  queuedRunKeys: readonly string[];
  /**
   * The UK date an admin ended the season, or absent while it is active. A season ended on or after its last day still
   * gets its final run (and nothing else); one ended early gets no more runs.
   */
  endedOn?: string | null;
};

export type ScheduledRunKind = "daily" | "final";

export type DueRun = {
  /** "daily" is a live-standings update; "final" covers the whole last day and becomes the final standings. */
  kind: ScheduledRunKind;
  seasonId: string;
  groupId: string;
  /** The season day the run is for: its date for a daily run, the season's last day for the final run. */
  dueOn: string;
  /** Evidence cutoff: 02:00 UK time on the day the run is due. */
  cutoffAt: Date;
  /** Deduplication key: a run with this key is queued at most once. */
  key: string;
};

/** One marker's expiry date from a participant's latest calculation (the marker evidence's `expiresOn`). */
export type DueExpiry = {
  participantId: string;
  seasonId: string;
  marker: string;
  /** The day the evidence stops counting (or, when `expired`, the day it stopped counting). */
  expiresOn: string;
  /** True when the calculation already reports the marker as expired. */
  expired: boolean;
  /** The scoring window length of the evidence that expires; absent for calculations stored before it was recorded. */
  windowDays?: number;
};

export type NoticeKind = "warning" | "expired";

export type DueNotice = {
  /** "warning": the evidence stops counting within its warning lead (see `warningLeadDays`). "expired": it has stopped counting. */
  kind: NoticeKind;
  participantId: string;
  seasonId: string;
  marker: string;
  expiresOn: string;
  /** Deduplication key: see `warningNoticeKey` and `expiredNoticeKey`. */
  key: string;
};

/** Everything the daily trigger should do now. Further kinds of work are added as further fields. */
/**
 * A stored notice that is still open: not yet closed by the daily update. A participant can dismiss an open notice from
 * the home screen; it is then hidden but stays open, so the same warning is not raised again while the marker is still
 * at risk.
 */
export type OpenNotice = { id: string; participantId: string; marker: string; kind: NoticeKind; expiresOn: string };

export type Due = {
  runs: DueRun[];
  /** Notices to create. */
  notices: DueNotice[];
  /** Open warnings whose marker is still at risk but now stops counting on a different day. */
  updatedNotices: Array<{ id: string; expiresOn: string }>;
  /** Open notices to close: the marker is safe again, has expired (closing its warning), or the notice is a duplicate. */
  resolvedNoticeIds: string[];
};

/** How many days ahead a participant is warned about long-window evidence, and how long after expiry a missed expired notice is still created. */
export const EXPIRY_NOTICE_DAYS = 7;
/**
 * How many days ahead a participant is warned about evidence from a window shorter than SHORT_WINDOW_DAYS. Someone
 * logging weekly into a 14-day window is seven days from expiring the day before each reading, so a week's warning
 * would reach them every week while they are on track; three days only reaches someone who has missed a week.
 */
export const SHORT_WINDOW_NOTICE_DAYS = 3;
export const SHORT_WINDOW_DAYS = 30;
/**
 * An open warning closes only once its marker is more than this many days beyond its warning lead. The gap stops a
 * warning closing and reopening (with another email) when someone logging at exactly the required rate keeps the date
 * moving back and forth across the lead.
 */
export const EXPIRY_SAFE_AGAIN_MARGIN_DAYS = 3;

/** How many days before expiry a marker's warning comes. Without a recorded window, the full week. */
export function warningLeadDays(windowDays: number | undefined): number {
  return windowDays !== undefined && windowDays < SHORT_WINDOW_DAYS ? SHORT_WINDOW_NOTICE_DAYS : EXPIRY_NOTICE_DAYS;
}
/** How long after its last day an ended season can still get a missed final run, so long-finished seasons get none. */
export const FINAL_RUN_CATCH_UP_DAYS = 14;

/** Deduplication key for an expired notice: one per participant, marker and expiry date. */
export function expiredNoticeKey(participantId: string, marker: string, expiresOn: string): string {
  return `expiry-notice:${participantId}:${marker}:${expiresOn}:expired`;
}

/**
 * Deduplication key for a warning: one per participant, marker and the day it was raised. A warning stays open while
 * its marker is at risk, so a second one on the same day can only come from a trigger firing twice.
 */
export function warningNoticeKey(participantId: string, marker: string, raisedOn: string): string {
  return `expiry-notice:${participantId}:${marker}:warning-from:${raisedOn}`;
}

export function scheduledRunKey(seasonId: string, kind: ScheduledRunKind, dueOn: string): string {
  return `scheduled-calculation:${seasonId}:${kind}:${dueOn}`;
}

/** The instant at which the wall clock in a time zone shows the given date and hour. */
function localInstant(date: string, hour: number, timeZone: string): Date {
  const guess = Date.parse(`${date}T${String(hour).padStart(2, "0")}:00:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(guess)).map((part) => [part.type, part.value]));
  const wall = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
  return new Date(guess - (wall - guess));
}

/** The UK calendar date of an instant, the date the daily update works in. */
export const dailyUpdateDate = (instant: Date) => localDate(instant, DAILY_UPDATE_TIME_ZONE);

const updateTimeOn = (date: string) => localInstant(date, DAILY_UPDATE_HOUR, DAILY_UPDATE_TIME_ZONE);

type NoticeDecision = Pick<Due, "notices" | "updatedNotices" | "resolvedNoticeIds">;

/**
 * What one marker's expiry means for its open notices. At risk (stops counting within its warning lead): exactly one open
 * warning, following the current date; one is raised (with its email) only when none is open. Expired: the warning is
 * closed and an expired notice is raised once, within seven days of the date. Safe again (more than
 * EXPIRY_SAFE_AGAIN_MARGIN_DAYS beyond the lead): every open notice for the marker is closed, so the next time it gets close a fresh
 * warning goes out.
 */
function noticeDecision(expiry: DueExpiry, open: readonly OpenNotice[], today: string): NoticeDecision {
  const decision: NoticeDecision = { notices: [], updatedNotices: [], resolvedNoticeIds: [] };
  const warnings = open.filter((notice) => notice.kind === "warning");
  const expiredNotices = open.filter((notice) => notice.kind === "expired");
  const base = { participantId: expiry.participantId, seasonId: expiry.seasonId, marker: expiry.marker, expiresOn: expiry.expiresOn };
  if (expiry.expired) {
    decision.resolvedNoticeIds.push(...warnings.map((notice) => notice.id));
    // An expired notice for an earlier expiry date belongs to a period that is over.
    decision.resolvedNoticeIds.push(...expiredNotices.filter((notice) => notice.expiresOn !== expiry.expiresOn).map((notice) => notice.id));
    const alreadyTold = expiredNotices.some((notice) => notice.expiresOn === expiry.expiresOn);
    if (!alreadyTold && expiry.expiresOn <= today && today < addDays(expiry.expiresOn, EXPIRY_NOTICE_DAYS)) {
      decision.notices.push({ kind: "expired", ...base, key: expiredNoticeKey(expiry.participantId, expiry.marker, expiry.expiresOn) });
    }
    return decision;
  }
  // The marker counts, so any "stopped counting" notice is out of date.
  decision.resolvedNoticeIds.push(...expiredNotices.map((notice) => notice.id));
  // A date already passed without an expired flag means the calculation is behind; leave everything as it is.
  if (expiry.expiresOn <= today) return decision;
  const lead = warningLeadDays(expiry.windowDays);
  const kept = warnings.at(-1);
  if (!kept) {
    if (expiry.expiresOn <= addDays(today, lead)) {
      decision.notices.push({ kind: "warning", ...base, key: warningNoticeKey(expiry.participantId, expiry.marker, today) });
    }
    return decision;
  }
  if (expiry.expiresOn > addDays(today, lead + EXPIRY_SAFE_AGAIN_MARGIN_DAYS)) {
    decision.resolvedNoticeIds.push(...warnings.map((notice) => notice.id));
    return decision;
  }
  decision.resolvedNoticeIds.push(...warnings.slice(0, -1).map((notice) => notice.id));
  if (kept.expiresOn !== expiry.expiresOn) decision.updatedNotices.push({ id: kept.id, expiresOn: expiry.expiresOn });
  return decision;
}

/** Open notices are listed oldest first; where several warnings are open for one marker, the newest is kept. */
export function whatsDue(input: { now: Date; seasons: readonly DueSeason[]; expiries?: readonly DueExpiry[]; openNotices?: readonly OpenNotice[] }): Due {
  const today = localDate(input.now, DAILY_UPDATE_TIME_ZONE);
  // The most recent day whose 02:00 update time has passed.
  const latest = input.now >= updateTimeOn(today) ? today : addDays(today, -1);
  const runs = input.seasons.flatMap((season): DueRun[] => {
    let run: DueRun | null = null;
    if (season.endedOn) {
      if (season.endedOn < season.endsOn || latest <= season.endsOn || latest > addDays(season.endsOn, FINAL_RUN_CATCH_UP_DAYS)) return [];
    }
    if (latest > season.endsOn) {
      run = { kind: "final", seasonId: season.seasonId, groupId: season.groupId, dueOn: season.endsOn, cutoffAt: updateTimeOn(addDays(season.endsOn, 1)), key: scheduledRunKey(season.seasonId, "final", season.endsOn) };
    } else if (latest > season.baselineEndsOn) {
      run = { kind: "daily", seasonId: season.seasonId, groupId: season.groupId, dueOn: latest, cutoffAt: updateTimeOn(latest), key: scheduledRunKey(season.seasonId, "daily", latest) };
    }
    return run && !season.queuedRunKeys.includes(run.key) ? [run] : [];
  });
  const due: Due = { runs, notices: [], updatedNotices: [], resolvedNoticeIds: [] };
  for (const expiry of input.expiries ?? []) {
    const open = (input.openNotices ?? []).filter((notice) => notice.participantId === expiry.participantId && notice.marker === expiry.marker);
    const decision = noticeDecision(expiry, open, today);
    due.notices.push(...decision.notices);
    due.updatedNotices.push(...decision.updatedNotices);
    due.resolvedNoticeIds.push(...decision.resolvedNoticeIds);
  }
  return due;
}
