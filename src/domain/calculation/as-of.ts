/**
 * The as-of date of a calculation run (YYYY-MM-DD, UTC): every marker's scoring window ends on this day.
 * It is the day of the run's evidence cutoff, but never later than the season's last day.
 */
export function calculationAsOf(input: { cutoffAt: Date; seasonEndsOn: string }): string {
  const cutoffDay = input.cutoffAt.toISOString().slice(0, 10);
  const seasonEnd = input.seasonEndsOn.slice(0, 10);
  return cutoffDay < seasonEnd ? cutoffDay : seasonEnd;
}
