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
};

export type NoticeKind = "warning" | "expired";

export type DueNotice = {
  /** "warning": the evidence stops counting within seven days. "expired": it has stopped counting. */
  kind: NoticeKind;
  participantId: string;
  seasonId: string;
  marker: string;
  expiresOn: string;
  /** Deduplication key: one notice of each kind per participant, marker and expiry date. */
  key: string;
};

/** Everything the daily trigger should do now. Further kinds of work are added as further fields. */
export type Due = { runs: DueRun[]; notices: DueNotice[] };

/** How many days ahead a participant is warned, and how long after expiry a missed expiry notice is still created. */
export const EXPIRY_NOTICE_DAYS = 7;
/** How long after its last day an ended season can still get a missed final run, so long-finished seasons get none. */
export const FINAL_RUN_CATCH_UP_DAYS = 14;

export function expiryNoticeKey(participantId: string, marker: string, expiresOn: string, kind: NoticeKind): string {
  return `expiry-notice:${participantId}:${marker}:${expiresOn}:${kind}`;
}

export function scheduledRunKey(seasonId: string, kind: ScheduledRunKind, dueOn: string): string {
  return `scheduled-calculation:${seasonId}:${kind}:${dueOn}`;
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The calendar date (YYYY-MM-DD) of an instant in a time zone. */
function localDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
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

function dueNotice(expiry: DueExpiry, today: string): DueNotice | null {
  const kind: NoticeKind | null = expiry.expired
    ? expiry.expiresOn <= today && today < addDays(expiry.expiresOn, EXPIRY_NOTICE_DAYS) ? "expired" : null
    : today < expiry.expiresOn && expiry.expiresOn <= addDays(today, EXPIRY_NOTICE_DAYS) ? "warning" : null;
  if (!kind) return null;
  return { kind, participantId: expiry.participantId, seasonId: expiry.seasonId, marker: expiry.marker, expiresOn: expiry.expiresOn, key: expiryNoticeKey(expiry.participantId, expiry.marker, expiry.expiresOn, kind) };
}

export function whatsDue(input: { now: Date; seasons: readonly DueSeason[]; expiries?: readonly DueExpiry[]; noticeKeys?: readonly string[] }): Due {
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
  const existing = new Set(input.noticeKeys ?? []);
  const notices = (input.expiries ?? []).flatMap((expiry) => dueNotice(expiry, today) ?? []).filter((notice) => !existing.has(notice.key));
  return { runs, notices };
}
