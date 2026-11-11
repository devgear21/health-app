import { describe, expect, it } from "vitest";
import { guidanceForReasons } from "@/domain/dashboard/guidance";

describe("participant evidence guidance",()=>{
  it("gives neutral next actions without interpreting health values",()=>{
    expect(guidanceForReasons(["vo2:vo2_minimum_three_readings"]).title).toBe("More readings needed");
    expect(guidanceForReasons(["hba1c:hba1c_context_missing"]).action).toMatch(/reviewer/);
    expect(guidanceForReasons(["body_fat:not_comparable"]).title).toBe("Comparable evidence needed");
  });
  it("does not invent an action when evidence is ready",()=>{
    expect(guidanceForReasons([])).toEqual({title:"Evidence ready",action:"No action is required for this published snapshot."});
  });
});
