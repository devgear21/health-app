import { describe, expect, it } from "vitest";
import { buildHomeMarkers, expiringSoon, improveNext, pointsAvailable, readingChange, withUnit } from "@/domain/dashboard/home";

describe("markers expiring soon", () => {
  const traceExpiring = { evidence: { current: {
    hba1c: { eligibility: "eligible", reading: "5.4", expiresOn: "2026-11-25" },
    vo2: { eligibility: "eligible", expiresOn: "2026-11-28" },
    sleep: { eligibility: "eligible", expiresOn: "2026-11-29" },
    waist_height: { eligibility: "provisional", reasons: ["waist_height_evidence_expired"], expiresOn: "2026-11-20" },
    body_fat: { eligibility: "eligible" },
  } } };

  it("lists markers whose evidence stops counting in the next seven days, soonest first", () => {
    expect(expiringSoon({ trace: traceExpiring, today: "2026-11-21", activeMarkers: [...active] })).toEqual([
      { marker: "hba1c", expiresOn: "2026-11-25" },
      { marker: "vo2", expiresOn: "2026-11-28" },
    ]);
  });
  it("leaves out markers that have already expired or have no expiry date", () => {
    expect(expiringSoon({ trace: traceExpiring, today: "2026-11-21", activeMarkers: ["waist_height", "body_fat"] })).toEqual([]);
  });
  it("lists short-window markers only in their last three days, like their warning", () => {
    const trace = { evidence: { current: {
      body_fat: { eligibility: "eligible", expiresOn: "2026-11-26", expiryWindowDays: 14 },
      resting_heart_rate: { eligibility: "eligible", expiresOn: "2026-11-24", expiryWindowDays: 14 },
      hba1c: { eligibility: "eligible", expiresOn: "2026-11-27", expiryWindowDays: 90 },
    } } };
    expect(expiringSoon({ trace, today: "2026-11-21", activeMarkers: ["body_fat", "resting_heart_rate", "hba1c"] })).toEqual([
      { marker: "resting_heart_rate", expiresOn: "2026-11-24" },
      { marker: "hba1c", expiresOn: "2026-11-27" },
    ]);
  });
  it("includes a marker expiring today, from an update made before today", () => {
    expect(expiringSoon({ trace: traceExpiring, today: "2026-11-25", activeMarkers: ["hba1c"] })).toEqual([{ marker: "hba1c", expiresOn: "2026-11-25" }]);
  });
  it("is empty for snapshots without evidence", () => {
    expect(expiringSoon({ trace: null, today: "2026-11-21", activeMarkers: [...active] })).toEqual([]);
  });
});

const active = ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"] as const;
const scoredMarker = (weight: string, baselineScore: string, currentScore: string, weightedHealth: string, weightedImprovement: string) =>
  ({ weight, configuredWeight: weight, baselineScore, currentScore, weightedHealth, weightedImprovement });

const trace = {
  status: "eligible",
  markers: {
    vo2: scoredMarker("29.411764705882", "50", "60", "17.647058823529", "5.882352941176"),
    waist_height: scoredMarker("23.529411764706", "90", "90", "21.176470588235", "5.882352941176"),
    resting_heart_rate: scoredMarker("17.647058823529", "70", "80", "14.117647058823", "3.529411764706"),
    body_fat: scoredMarker("17.647058823529", "60", "60", "10.588235294117", "0"),
    sleep: scoredMarker("11.764705882354", "100", "100", "11.764705882354", "2.941176470589"),
  },
  coveredMarkers: ["vo2", "waist_height", "resting_heart_rate", "body_fat", "sleep"],
  missingMarkers: ["hba1c"],
  evidence: {
    baseline: { vo2: { reading: "37" }, waist_height: { reading: "0.52" }, resting_heart_rate: { reading: "72" }, body_fat: { reading: "22.4" }, sleep: { reading: "7.25" } },
    current: { vo2: { reading: "42" }, waist_height: { reading: "0.5" }, resting_heart_rate: { reading: "68" }, body_fat: { reading: "22.4" }, sleep: { reading: "7.5" } },
  },
};
const shares = { healthShare: "70", improvementShare: "30" };

describe("home marker rows", () => {
  const rows = buildHomeMarkers({ trace, activeMarkers: [...active], ...shares });

  it("shows the reading, its change since baseline, the score and the contribution to your score", () => {
    expect(rows.find((row) => row.marker === "vo2")).toEqual({
      marker: "vo2", counted: true, reading: "42", unit: "ml/kg/min", baselineReading: "37", change: "+5", score: "60",
      contribution: "14.117647058823",
    });
  });

  it("adds contributions up to the overall score", () => {
    const total = rows.reduce((sum, row) => sum + Number(row.contribution ?? 0), 0);
    const health = Object.values(trace.markers).reduce((sum, marker) => sum + Number(marker.weightedHealth), 0);
    const improvement = Object.values(trace.markers).reduce((sum, marker) => sum + Number(marker.weightedImprovement), 0);
    expect(total).toBeCloseTo(health * 0.7 + improvement * 0.3, 9);
  });

  it("shows a missing marker as not counted", () => {
    expect(rows.find((row) => row.marker === "hba1c")).toEqual({ marker: "hba1c", counted: false, reading: null, unit: "%", baselineReading: null, change: null, score: null, contribution: null });
  });

  it("still shows readings and scores for someone who is not ranked yet", () => {
    const unranked = buildHomeMarkers({ trace: { status: "provisional", markers: {}, evidence: { baseline: {}, current: { vo2: { reading: "41", score: "55" } } } }, activeMarkers: ["vo2"], ...shares });
    expect(unranked[0]).toMatchObject({ counted: false, reading: "41", score: "55", contribution: null });
  });
});

describe("reading changes", () => {
  it("formats changes in the marker's own units", () => {
    expect(readingChange("vo2", "37", "42")).toBe("+5");
    expect(readingChange("body_fat", "22.4", "22.4")).toBe("0");
    expect(readingChange("sleep", "7.25", "7.5")).toBe("+0.3");
    expect(readingChange("waist_height", "0.52", "0.5")).toBe("−0.02");
    expect(readingChange("resting_heart_rate", "72", "68")).toBe("−4");
    expect(readingChange("vo2", null, "42")).toBeNull();
  });
});

describe("what to improve next", () => {
  it("points at a missing marker first", () => {
    expect(improveNext({ trace, ...shares })).toEqual({ kind: "missing", marker: "hba1c" });
  });

  it("otherwise names the marker with the most points available on your score", () => {
    // body fat: 17.647 × (100 − 60) / 100 × 0.7 = 4.94; vo2: 29.41 × 40 / 100 × 0.7 = 8.24
    expect(improveNext({ trace: { ...trace, missingMarkers: [] }, ...shares })).toEqual({ kind: "opportunity", marker: "vo2", points: "8.235294117647" });
  });

  it("has nothing to suggest when every marker is at full score or nobody is ranked", () => {
    const perfect = { ...trace, missingMarkers: [], markers: { sleep: trace.markers.sleep } };
    expect(improveNext({ trace: perfect, ...shares })).toBeNull();
    expect(improveNext({ trace: { status: "provisional", markers: {} }, ...shares })).toBeNull();
  });
});

describe("readings with units", () => {
  it("attaches % directly, spaces other units and adds nothing for a blank unit", () => {
    expect(withUnit("24.1", "%")).toBe("24.1%");
    expect(withUnit("62", "bpm")).toBe("62 bpm");
    expect(withUnit("0.48", "")).toBe("0.48");
    expect(withUnit(null, "bpm")).toBe("—");
  });
});

describe("points still available on a marker", () => {
  const trace = { status: "eligible", markers: {
    vo2: { weight: "20", currentScore: "60" },
    sleep: { weight: "10", currentScore: "99.9" },
    hba1c: { weight: "20" },
  } };
  it("matches the opportunity improveNext reports for the same marker", () => {
    expect(improveNext({ trace, healthShare: "70" })).toEqual({ kind: "opportunity", marker: "vo2", points: pointsAvailable({ trace, marker: "vo2", healthShare: "70" }) });
    expect(pointsAvailable({ trace, marker: "vo2", healthShare: "70" })).toBe("5.6");
  });
  it("is null for a marker at (nearly) full points or not counted", () => {
    expect(pointsAvailable({ trace, marker: "sleep", healthShare: "70" })).toBeNull();
    expect(pointsAvailable({ trace, marker: "hba1c", healthShare: "70" })).toBeNull();
  });
});