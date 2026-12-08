import { describe, expect, it } from "vitest";

import { addDays } from "@/domain/dates";
import { restingHeartRateAverage } from "@/domain/integrations/rhr-rolling";

const today = "2026-12-08";
/** One night per day, `daysBack` days before today, at the given value. */
const nights = (daysBack: readonly number[], value = "50") => daysBack.map((back) => ({ localDate: addDays(today, -back), value }));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

describe("resting heart rate 30-day average", () => {
  it("needs at least 20 of the last 30 nights", () => {
    expect(restingHeartRateAverage(nights(range(1, 20)), today)).toBe("50");
    expect(restingHeartRateAverage(nights(range(1, 19)), today)).toBeNull();
    expect(restingHeartRateAverage([], today)).toBeNull();
  });

  it("counts nights anywhere in the 30 before today, gaps included", () => {
    const scattered = [...range(1, 10), ...range(21, 30)];
    expect(restingHeartRateAverage([...nights(scattered.slice(0, 10), "50"), ...nights(scattered.slice(10), "60")], today)).toBe("55");
  });

  it("ignores tonight's night and nights more than 30 before today", () => {
    const window = nights(range(1, 19));
    expect(restingHeartRateAverage([...window, ...nights([0], "90")], today)).toBeNull();
    expect(restingHeartRateAverage([...window, ...nights([31], "90")], today)).toBeNull();
    expect(restingHeartRateAverage([...window, ...nights([30], "70")], today)).toBe("51");
  });

  it("rounds the mean to one decimal place, half up", () => {
    // 20 nights: 19 at 50 and one at 51 → 50.05 → 50.1
    expect(restingHeartRateAverage([...nights(range(1, 19), "50"), ...nights([20], "51")], today)).toBe("50.1");
    // 21 nights: 20 at 50 and one at 51 → 50.047… → 50
    expect(restingHeartRateAverage([...nights(range(1, 20), "50"), ...nights([21], "51")], today)).toBe("50");
    // 21 nights: 20 at 50 and one at 53 → 50.142… → 50.1
    expect(restingHeartRateAverage([...nights(range(1, 20), "50"), ...nights([21], "53")], today)).toBe("50.1");
  });

  it("averages decimal nights exactly", () => {
    // 19 nights at 40.3 and one at 31.3 sum to exactly 797, a mean of 39.85 → 39.9 (float sums land just under the half).
    expect(restingHeartRateAverage([...nights(range(1, 19), "40.3"), ...nights([20], "31.3")], today)).toBe("39.9");
  });
});
