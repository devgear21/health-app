import { describe, expect, it } from "vitest";

import { calculationAsOf } from "@/domain/calculation/as-of";

describe("a calculation run's as-of date", () => {
  const season = { seasonEndsOn: "2027-03-31" };

  it("is the day of the run's evidence cutoff, in UTC", () => {
    expect(calculationAsOf({ ...season, cutoffAt: new Date("2027-02-10T02:00:00Z") })).toBe("2027-02-10");
    expect(calculationAsOf({ ...season, cutoffAt: new Date("2027-02-10T23:59:59Z") })).toBe("2027-02-10");
  });

  it("never runs past the season's last day, so a late recalculation reproduces the final standings", () => {
    expect(calculationAsOf({ ...season, cutoffAt: new Date("2027-03-31T12:00:00Z") })).toBe("2027-03-31");
    expect(calculationAsOf({ ...season, cutoffAt: new Date("2027-05-02T09:00:00Z") })).toBe("2027-03-31");
  });
});
