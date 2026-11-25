import { describe, expect, it } from "vitest";
import { resolveBodyFatGoalposts, resolveVo2Target, type FrozenSeasonProfile } from "@/domain/policies/references";

const profile: FrozenSeasonProfile = { profileVersion: "profile-v1", ageBand: "30-39", referenceCategory: "Female", verifiedHeightCm: "165", heightVersion: "height-v1", referenceVersion: "draft-reference-v1" };

describe("MKR-01 frozen VO2 references", () => {
  it("resolves only the frozen supported category and age band", () => expect(resolveVo2Target(profile)).toEqual({ status: "supported", target: "42.4" }));
  it("does not extrapolate unsupported age bands", () => expect(resolveVo2Target({ ...profile, ageBand: "80-89" })).toEqual({ status: "outside_scope", reason: "vo2_reference_not_found" }));
});

describe("MKR-07 frozen body-fat references", () => {
  it("puts the zero goalpost 12 points above the full-score goalpost for the grouped age band", () => expect(resolveBodyFatGoalposts(profile)).toEqual({ status: "supported", floor: "21", full: "33", zero: "45" }));
  it("uses the PDF example's goalposts for a man in his fifties", () => expect(resolveBodyFatGoalposts({ ...profile, ageBand: "50-59", referenceCategory: "Male" })).toEqual({ status: "supported", floor: "11", full: "22", zero: "34" }));
  it("keeps unsupported context outside scope", () => expect(resolveBodyFatGoalposts({ ...profile, ageBand: "80-89" })).toEqual({ status: "outside_scope", reason: "body_fat_reference_not_found" }));
});
