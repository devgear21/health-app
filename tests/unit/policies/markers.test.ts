import { describe, expect, it } from "vitest";
import { graphLabels, logReadingHref, markerLabels, scoredMarkerFor } from "@/domain/policies/markers";

describe("marker graph labels",()=>{
  it("names the waist graph after what it plots, waist in cm, not the waist-to-height ratio",()=>{
    expect(graphLabels.waist_height).toBe("Waist");
  });
  it("uses each other marker's usual label",()=>{
    expect(graphLabels.vo2).toBe(markerLabels.vo2);
    expect(graphLabels.sleep).toBe("Sleep");
  });
});

describe("scored markers and the measurement form",()=>{
  it("links to the form by the stored measurement kind, not the scoring key",()=>{
    expect(logReadingHref("vo2")).toBe("/measurements/new?marker=vo2_max");
    expect(logReadingHref("waist_height")).toBe("/measurements/new?marker=waist_circumference");
    expect(logReadingHref("hba1c")).toBe("/measurements/new?marker=hba1c");
  });
  it("maps a stored kind back to the marker it scores, and unscored kinds to null",()=>{
    expect(scoredMarkerFor("vo2_max")).toBe("vo2");
    expect(scoredMarkerFor("waist_circumference")).toBe("waist_height");
    expect(scoredMarkerFor("body_weight")).toBeNull();
  });
});