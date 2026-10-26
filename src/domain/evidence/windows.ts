type Window = { start: string; endExclusive: string };
const instant = (value: string): number => {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new RangeError("invalid date or instant");
  return parsed;
};

export function validateNonOverlappingWindows(baseline: Window, current: Window): { valid: true } | { valid: false; reason: string } {
  const baselineStart = instant(baseline.start);
  const baselineEnd = instant(baseline.endExclusive);
  const currentStart = instant(current.start);
  const currentEnd = instant(current.endExclusive);
  if (baselineEnd <= baselineStart || currentEnd <= currentStart) throw new RangeError("evidence windows must be increasing");
  return baselineStart < currentEnd && currentStart < baselineEnd ? { valid: false, reason: "evidence_windows_overlap" } : { valid: true };
}

export function classifyHba1cTiming(labDate: string, window: Window, allowedDaysOutsideWindow: number): { eligible: true } | { eligible: false; reason: string } {
  if (!Number.isInteger(allowedDaysOutsideWindow) || allowedDaysOutsideWindow < 0) throw new RangeError("HbA1c timing tolerance must be a non-negative whole day count");
  const day = instant(`${labDate}T00:00:00Z`);
  const start = instant(window.start);
  const end = instant(window.endExclusive);
  const tolerance = allowedDaysOutsideWindow * 24 * 60 * 60 * 1000;
  return day >= start - tolerance && day < end + tolerance ? { eligible: true } : { eligible: false, reason: "hba1c_outside_configured_timing" };
}
