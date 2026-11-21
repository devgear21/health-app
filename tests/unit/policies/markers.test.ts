import { describe, expect, it } from "vitest";
import { graphLabels, markerLabels } from "@/domain/policies/markers";

describe("marker graph labels",()=>{
  it("names the waist graph after what it plots, waist in cm, not the waist-to-height ratio",()=>{
    expect(graphLabels.waist_height).toBe("Waist");
  });
  it("uses each other marker's usual label",()=>{
    expect(graphLabels.vo2).toBe(markerLabels.vo2);
    expect(graphLabels.sleep).toBe("Sleep");
  });
});
