import { describe, expect, it } from "vitest";
import { buildMarkerGraphs, buildProgressBlocks, buildScoreGraph, type GraphRange, peerGraphReadings, percentChange } from "@/domain/dashboard/progress";

const trace = {
  status: "eligible",
  markers: {
    vo2: { weight: "25", configuredWeight: "25", baselineScore: "60", currentScore: "80" },
    resting_heart_rate: { weight: "15", configuredWeight: "15", baselineScore: "90", currentScore: "85" },
  },
  missingMarkers: ["hba1c"],
  evidence: {
    baseline: { vo2: { reading: "37" }, resting_heart_rate: { reading: "72" }, hba1c: { reading: "5.4" } },
    current: { vo2: { reading: "42" }, resting_heart_rate: { reading: "68" } },
  },
};

describe("progress blocks", () => {
  const blocks = buildProgressBlocks({ trace, activeMarkers: ["vo2", "hba1c", "resting_heart_rate"] });

  it("shows baseline, current, change, percentage and the health points the change earned", () => {
    expect(blocks[0]).toEqual({
      marker: "vo2", counted: true, unit: "ml/kg/min", baselineReading: "37", currentReading: "42", change: "+5", percentChange: "+13.5%",
      baselineScore: "60", currentScore: "80", healthPoints: "5",
    });
  });

  it("shows lost points as negative", () => {
    expect(blocks[2]).toMatchObject({ marker: "resting_heart_rate", change: "−4", percentChange: "−5.6%", healthPoints: "-0.75" });
  });

  it("keeps a marker that is not counted, with whatever readings exist", () => {
    expect(blocks[1]).toEqual({
      marker: "hba1c", counted: false, unit: "%", baselineReading: "5.4", currentReading: null, change: null, percentChange: null,
      baselineScore: null, currentScore: null, healthPoints: null,
    });
  });
});

describe("percentage change", () => {
  it("matches the brief's example and handles zero and missing baselines", () => {
    expect(percentChange("37", "42")).toBe("+13.5%");
    expect(percentChange("22.4", "22.4")).toBe("0%");
    expect(percentChange("0", "5")).toBeNull();
    expect(percentChange(null, "5")).toBeNull();
  });
});

describe("marker graphs", () => {
  const now = new Date("2026-06-30T12:00:00Z");
  const reading = (id: string, marker: string, day: string, value: string, supersedesId: string | null = null) =>
    ({ id, marker, capturedAt: new Date(`${day}T08:00:00Z`), normalizedPayload: { value }, supersedesId });
  const graphTrace = {
    markers: { hba1c: { baselineSelectedIds: ["h1"], currentSelectedIds: ["h3"], baselineScore: "70", currentScore: "75" } },
    evidence: { baseline: { hba1c: { reading: "5.9" } }, current: { hba1c: { reading: "5.6" } } },
  };
  const readings = [
    reading("h1", "hba1c", "2026-03-01", "5.9"),
    reading("h2", "hba1c", "2026-05-01", "5.8"),
    reading("h2b", "hba1c", "2026-05-01", "5.7", "h2"),
    reading("h3", "hba1c", "2026-06-20", "5.6"),
    reading("w1", "body_weight", "2026-06-20", "80"),
  ];

  it("plots counted readings apart from ones that no longer count, and leaves superseded readings out", () => {
    const [graph] = buildMarkerGraphs({ readings, trace: graphTrace, activeMarkers: ["hba1c"], range: "all", now });
    expect(graph.marker).toBe("hba1c");
    expect(graph.points).toEqual([
      { id: "h1", date: "2026-03-01", value: 5.9, counted: false },
      { id: "h2b", date: "2026-05-01", value: 5.7, counted: false },
      { id: "h3", date: "2026-06-20", value: 5.6, counted: true },
    ]);
    expect(graph.baseline).toBe(5.9);
    expect(graph.from).toBe("2026-03-01");
    expect(graph.to).toBe("2026-06-30");
  });

  it("keeps only readings inside the selected range", () => {
    const ids = (range: GraphRange) => buildMarkerGraphs({ readings, trace: graphTrace, activeMarkers: ["hba1c"], range, now })[0];
    expect(ids("30d").points.map((point) => point.id)).toEqual(["h3"]);
    expect(ids("30d").from).toBe("2026-05-31");
    expect(ids("90d").points.map((point) => point.id)).toEqual(["h2b", "h3"]);
    expect(ids("6m").from).toBe("2025-12-30");
    expect(ids("12m").from).toBe("2025-06-30");
  });

  it("starts month ranges on the same day N months earlier, clamped to the end of a shorter month", () => {
    const from = (range: GraphRange, day: string) =>
      buildMarkerGraphs({ readings: [], trace: {}, activeMarkers: ["hba1c"], range, now: new Date(`${day}T12:00:00Z`) })[0]!.from;
    expect(from("6m", "2026-05-15")).toBe("2025-11-15");
    expect(from("6m", "2026-08-31")).toBe("2026-02-28");
    expect(from("12m", "2028-02-29")).toBe("2027-02-28");
    expect(from("6m", "2028-08-31")).toBe("2028-02-29");
  });

  it("averages the baseline readings and gives a marker with no readings an empty graph", () => {
    const waist = [reading("a", "waist_circumference", "2026-06-01", "90"), reading("b", "waist_circumference", "2026-06-02", "91")];
    const [graph, empty] = buildMarkerGraphs({
      readings: waist, trace: { markers: { waist_height: { baselineSelectedIds: ["a", "b"], currentSelectedIds: ["a", "b"] } } },
      activeMarkers: ["waist_height", "sleep"], range: "30d", now,
    });
    expect(graph).toMatchObject({ unit: "cm", baseline: 90.5 });
    expect(empty).toEqual({ marker: "sleep", unit: "h", from: "2026-05-31", to: "2026-06-30", points: [], baseline: null });
  });

  it("leaves out readings a reviewer rejected or that are flagged and waiting for review", () => {
    const reviewed = [
      { ...reading("ok", "hba1c", "2026-06-01", "5.7"), reviewDecision: null, intakeFlags: [] },
      { ...reading("approved", "hba1c", "2026-06-02", "5.6"), reviewDecision: "eligible", intakeFlags: ["large_change_from_previous"] },
      { ...reading("rejected", "hba1c", "2026-06-03", "9.9"), reviewDecision: "rejected", intakeFlags: [] },
      { ...reading("flagged", "hba1c", "2026-06-04", "9.8"), reviewDecision: null, intakeFlags: ["large_change_from_previous"] },
    ];
    const [graph] = buildMarkerGraphs({ readings: reviewed, trace: graphTrace, activeMarkers: ["hba1c"], range: "all", now });
    expect(graph.points.map((point) => point.id)).toEqual(["ok", "approved"]);
  });
});

describe("a friend's reading graphs", () => {
  const reading = (id: string, day: string) => ({ id, marker: "hba1c", capturedAt: new Date(`${day}T08:00:00Z`), normalizedPayload: { value: "5.6" }, supersedesId: null });
  const readings = [reading("last-season", "2025-11-01"), reading("pre-season-baseline", "2026-02-20"), reading("in-season", "2026-04-01")];
  const trace = { markers: { hba1c: { baselineSelectedIds: ["pre-season-baseline"], currentSelectedIds: ["in-season"] } } };

  it("shows only this season's readings and the readings scored in it", () => {
    expect(peerGraphReadings(readings, { trace, seasonStartsOn: "2026-03-01", healthDataWithdrawn: false }).map((item) => item.id)).toEqual(["pre-season-baseline", "in-season"]);
  });
  it("shows no readings once the friend has withdrawn health-data consent", () => {
    expect(peerGraphReadings(readings, { trace, seasonStartsOn: "2026-03-01", healthDataWithdrawn: true })).toEqual([]);
  });
});

describe("overall score graph", () => {
  const now = new Date("2026-06-30T12:00:00Z");
  const update = (day: string, overallScore: string | null) => ({ publishedAt: new Date(`${day}T02:00:00Z`), overallScore });

  it("plots the overall score from each update in the range, oldest first, skipping updates where the participant was unranked", () => {
    const graph = buildScoreGraph({ updates: [update("2026-06-29", "71.25"), update("2026-06-10", null), update("2026-06-01", "68.5"), update("2026-04-01", "60")], range: "30d", now });
    expect(graph).toEqual({ from: "2026-05-31", to: "2026-06-30", points: [{ date: "2026-06-01", score: 68.5 }, { date: "2026-06-29", score: 71.25 }] });
    expect(buildScoreGraph({ updates: [update("2026-04-01", "60")], range: "all", now }).from).toBe("2026-04-01");
  });
});
