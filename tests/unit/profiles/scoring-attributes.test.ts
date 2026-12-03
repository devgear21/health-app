import { describe, expect, it } from "vitest";

import { ageBandOn, canSelfDeclareScoringProfile, declarableAgeBandOn, onboardingStep } from "@/domain/profiles/scoring-attributes";

describe("declarable age band", () => {
  it("accepts ages the reference tables cover, 20 to 79", () => {
    expect(declarableAgeBandOn("2006-12-02", "2026-12-02")).toBe("20-29");
    expect(declarableAgeBandOn("1947-12-03", "2026-12-02")).toBe("70-79");
  });

  it("refuses a date of birth that makes the person younger than 20 or older than 79", () => {
    // A placeholder date two weeks ago gave a real participant an "0-9" band that no reference table covers.
    expect(() => declarableAgeBandOn("2026-11-14", "2026-12-02")).toThrow(RangeError);
    expect(() => declarableAgeBandOn("2006-12-03", "2026-12-02")).toThrow(RangeError);
    expect(() => declarableAgeBandOn("1946-12-02", "2026-12-02")).toThrow(RangeError);
  });
});

describe("age band from date of birth", () => {
  it("uses completed years on the given date", () => {
    expect(ageBandOn("1990-06-15", "2026-06-14")).toBe("30-39");
    expect(ageBandOn("1990-06-15", "2026-06-15")).toBe("30-39");
    expect(ageBandOn("1986-06-15", "2026-06-14")).toBe("30-39");
    expect(ageBandOn("1986-06-15", "2026-06-15")).toBe("40-49");
  });

  it("gives bands outside the reference tables instead of clamping, so they stay outside scope", () => {
    expect(ageBandOn("1940-01-01", "2026-01-01")).toBe("80-89");
    expect(ageBandOn("2010-01-01", "2026-01-01")).toBe("10-19");
  });

  it("treats a 29 February birthday as reached on 1 March in non-leap years", () => {
    expect(ageBandOn("1996-02-29", "2026-02-28")).toBe("20-29");
    expect(ageBandOn("1996-02-29", "2026-03-01")).toBe("30-39");
  });

  it("rejects impossible dates and birthdays after the reference date", () => {
    expect(() => ageBandOn("1990-02-30", "2026-01-01")).toThrow(RangeError);
    expect(() => ageBandOn("2027-01-01", "2026-01-01")).toThrow(RangeError);
  });
});

describe("self-declared scoring profile lock", () => {
  it("allows the first declaration at any time, including mid-season", () => {
    expect(canSelfDeclareScoringProfile({ hasProfile: false, seasonActive: true })).toBe(true);
  });

  it("allows changes only while no season is active", () => {
    expect(canSelfDeclareScoringProfile({ hasProfile: true, seasonActive: false })).toBe(true);
    expect(canSelfDeclareScoringProfile({ hasProfile: true, seasonActive: true })).toBe(false);
  });
});

describe("onboarding step", () => {
  it("asks for the privacy notice and health-data consent first", () => {
    expect(onboardingStep({ decisions: {}, hasScoringProfile: false })).toBe("consent");
    expect(onboardingStep({ decisions: { participation: "acknowledged" }, hasScoringProfile: true })).toBe("consent");
    expect(onboardingStep({ decisions: { participation: "acknowledged", health_data_processing: "withdrawn" }, hasScoringProfile: true })).toBe("consent");
  });

  it("then asks for the scoring profile, then is complete", () => {
    const decisions = { participation: "acknowledged", health_data_processing: "granted" } as const;
    expect(onboardingStep({ decisions, hasScoringProfile: false })).toBe("scoring_profile");
    expect(onboardingStep({ decisions, hasScoringProfile: true })).toBe("complete");
  });
});
