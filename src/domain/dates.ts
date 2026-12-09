/** Calendar-date helpers shared across the app. Dates are YYYY-MM-DD strings; days are whole UTC days. */

export const DAY_MS = 86_400_000;

/** The year, month and day of a YYYY-MM-DD date that exists on the calendar, or null (so 2026-02-30 is null, 2028-02-29 is not). */
export function calendarDateParts(value: string): [year: number, month: number, day: number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const roundTrip = new Date(0);
  roundTrip.setUTCFullYear(year, month - 1, day); // unlike Date.UTC, keeps years 0-99 as written
  const exists = roundTrip.getUTCFullYear() === year && roundTrip.getUTCMonth() === month - 1 && roundTrip.getUTCDate() === day;
  return exists ? [year, month, day] : null;
}

/** Whether a string is a YYYY-MM-DD date that exists on the calendar. */
export function isCalendarDate(value: string): boolean {
  return calendarDateParts(value) !== null;
}

/** The date `days` days after (or, when negative, before) a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The time zone if the runtime knows it, otherwise UTC. */
export function safeTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/** The calendar date (YYYY-MM-DD) of an instant in a time zone. */
export function localDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/** An instant as the app writes dates for people: "8 Dec 2026". In the runtime's time zone unless one is given. */
export function formatDate(instant: Date | string, timeZone?: string): string {
  return new Date(instant).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone });
}

/** An instant with its 24-hour time: "8 Dec 2026, 21:27". In the runtime's time zone unless one is given. */
export function formatDateTime(instant: Date | string, timeZone?: string): string {
  return new Date(instant).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
}

/** The calendar date and 24-hour wall-clock time (HH:MM) of an instant in a time zone. */
export function zonedDateTime(instant: Date, timeZone: string): { day: string; time: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instant).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
