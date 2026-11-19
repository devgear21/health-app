import { describe, expect, it } from "vitest";
import { buildProgressBlocks, percentChange } from "@/domain/dashboard/progress";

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
