import { describe, expect, it } from "vitest";

import { addDays, calendarDateParts, isCalendarDate, localDate, safeTimeZone, zonedDateTime } from "@/domain/dates";

describe("calendar date helpers", () => {
  it("accepts only YYYY-MM-DD dates that exist on the calendar", () => {
    expect(calendarDateParts("2028-02-29")).toEqual([2028, 2, 29]);
    expect(calendarDateParts("0026-02-28")).toEqual([26, 2, 28]);
    expect(isCalendarDate("2026-02-30")).toBe(false);
    expect(isCalendarDate("2026-13-45")).toBe(false);
    expect(isCalendarDate("2027-02-29")).toBe(false);
    expect(isCalendarDate("2026-1-1")).toBe(false);
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("gives the calendar date in a time zone, not in UTC", () => {
    expect(localDate(new Date("2026-08-09T23:30:00Z"), "Europe/London")).toBe("2026-08-10");
    expect(localDate(new Date("2026-08-09T23:30:00Z"), "UTC")).toBe("2026-08-09");
  });

  it("gives the date and 24-hour time in a time zone", () => {
    expect(zonedDateTime(new Date("2026-11-21T02:05:00Z"), "America/New_York")).toEqual({ day: "2026-11-20", time: "21:05" });
  });

  it("falls back to UTC for an unknown time zone", () => {
    expect(safeTimeZone("Europe/Berlin")).toBe("Europe/Berlin");
    expect(safeTimeZone("Not/AZone")).toBe("UTC");
  });
});
