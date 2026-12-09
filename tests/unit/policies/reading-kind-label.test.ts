import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime } from "@/domain/dates";
import { readingKindLabel } from "@/domain/policies/markers";

describe("reading kind labels", () => {
  it.each([["vo2_max", "VO₂ max"], ["waist_circumference", "Waist"], ["resting_heart_rate", "Resting heart rate"], ["body_weight", "Weight"], ["blood_pressure", "Blood pressure"]])("labels %s as %s", (kind, label) => {
    expect(readingKindLabel(kind)).toBe(label);
  });
});

describe("display dates", () => {
  it("writes dates and times the way the rest of the app does", () => {
    expect(formatDate(new Date("2026-12-08T21:27:00Z"), "UTC")).toBe("8 Dec 2026");
    expect(formatDateTime("2026-12-08T21:27:00Z", "UTC")).toBe("8 Dec 2026, 21:27");
  });
});
