import { describe, expect, it } from "vitest";
import { baselineChecklist, seasonStarting } from "@/domain/dashboard/season-start";
import { defaultEvidenceRules } from "@/domain/policies/evidence-rules";

const active = ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"] as const;
const reading = (marker: string, day: string, method = "any") => ({ marker, method, capturedAt: `${day}T07:00:00Z` });
const checklist = (readings: ReturnType<typeof reading>[], rules = defaultEvidenceRules()) =>
  baselineChecklist({ activeMarkers: [...active], evidenceRules: rules, baselineEndsOn: "2026-11-14", readings });

describe("season starting", () => {
  it("lasts until the baseline window has closed", () => {
    expect(seasonStarting({ baselineEndsOn: "2026-11-14", today: "2026-11-14" })).toBe(true);
    expect(seasonStarting({ baselineEndsOn: "2026-11-14", today: "2026-11-15" })).toBe(false);
  });
});

describe("baseline checklist", () => {
  it("says what every marker still needs when nothing is recorded", () => {
    expect(checklist([])).toEqual([
      { marker: "vo2", done: false, needs: "A laboratory or treadmill test, or 3 watch readings" },
      { marker: "waist_height", done: false, needs: "2 measurements" },
      { marker: "hba1c", done: false, needs: "1 test result" },
      { marker: "resting_heart_rate", done: false, needs: "A watch 30-day average, or 3 morning pulse readings" },
      { marker: "body_fat", done: false, needs: "3 readings" },
      { marker: "sleep", done: false, needs: "10 nights" },
    ]);
  });

  it("counts down what is left and ticks off markers that have enough", () => {
    const items = checklist([
      reading("vo2_max", "2026-11-02", "Wearable estimate"), reading("vo2_max", "2026-11-03", "Wearable estimate"),
      reading("waist_circumference", "2026-11-05"), reading("waist_circumference", "2026-11-05"),
      reading("resting_heart_rate", "2026-11-04", "Manual pulse on waking"), reading("resting_heart_rate", "2026-11-04", "Manual pulse on waking"),
      ...["01", "02", "03", "04"].map((day) => reading("sleep", `2026-11-${day}`)),
    ]);
    expect(items.find((item) => item.marker === "vo2")).toEqual({ marker: "vo2", done: false, needs: "A laboratory or treadmill test, or 1 more watch reading" });
    expect(items.find((item) => item.marker === "waist_height")).toEqual({ marker: "waist_height", done: true, needs: null });
    expect(items.find((item) => item.marker === "resting_heart_rate")).toEqual({ marker: "resting_heart_rate", done: false, needs: "A watch 30-day average, or 2 more morning pulse readings" });
    expect(items.find((item) => item.marker === "sleep")).toEqual({ marker: "sleep", done: false, needs: "6 more nights" });
  });

  it("accepts a single laboratory test or a watch 30-day average", () => {
    const items = checklist([reading("vo2_max", "2026-10-01", "Laboratory test"), reading("resting_heart_rate", "2026-11-10", "Wearable 30-day average")]);
    expect(items.filter((item) => item.done).map((item) => item.marker)).toEqual(["vo2", "resting_heart_rate"]);
  });

  it("counts a slow test taken before the season if it is still inside its window when the baseline window closes", () => {
    expect(checklist([reading("hba1c", "2026-08-20")]).find((item) => item.marker === "hba1c")!.done).toBe(true);
    expect(checklist([reading("hba1c", "2026-08-14")]).find((item) => item.marker === "hba1c")!.done).toBe(false);
  });

  it("ignores readings outside the marker's window", () => {
    const items = checklist([reading("body_fat", "2026-10-20"), reading("body_fat", "2026-10-21"), reading("body_fat", "2026-10-22")]);
    expect(items.find((item) => item.marker === "body_fat")).toEqual({ marker: "body_fat", done: false, needs: "3 readings" });
  });

  it("follows the season's evidence rules", () => {
    const rules = defaultEvidenceRules();
    rules.body_fat = { windowDays: 60, minimumReadings: 1 };
    expect(checklist([reading("body_fat", "2026-10-20")], rules).find((item) => item.marker === "body_fat")!.done).toBe(true);
  });

  it("lists only the season's active markers", () => {
    expect(baselineChecklist({ activeMarkers: ["sleep"], evidenceRules: defaultEvidenceRules(), baselineEndsOn: "2026-11-14", readings: [] }).map((item) => item.marker)).toEqual(["sleep"]);
  });
});
