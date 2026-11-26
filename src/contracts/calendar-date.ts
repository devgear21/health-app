import { z } from "zod";

import { isCalendarDate } from "@/domain/dates";

/** A YYYY-MM-DD date that exists on the calendar. */
export const calendarDate = z.string().refine(isCalendarDate, "must be a real calendar date (YYYY-MM-DD)");
