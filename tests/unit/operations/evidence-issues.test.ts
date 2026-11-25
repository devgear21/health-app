import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { evidenceIssueCategory, projectEvidenceIssues } from "@/domain/operations/evidence-issues";
import type { MarkerKey } from "@/domain/policies/config";

describe("evidence operations projection", () => {
  it("uses calculation reasons and marks evidence that left its scoring window as expired, without exposing values", () => {
    const issues = projectEvidenceIssues({
      snapshots: [
        { participantId: "p1", alias: "Alex", reasonCodes: ["vo2:vo2_evidence_expired", "sleep:sleep_timing_incomplete", "hba1c:hba1c_evidence_missing"] },
        { participantId: "p2", alias: "Blair", reasonCodes: ["waist_height:method_changed", "body_fat:device_changed"] },
      ],
    });
    expect(issues).toEqual([
      { participantId: "p2", alias: "Blair", marker: "body_fat", category: "device_mismatch", reasonCode: "body_fat:device_changed" },
      { participantId: "p1", alias: "Alex", marker: "vo2", category: "expired", reasonCode: "vo2:vo2_evidence_expired" },
      { participantId: "p2", alias: "Blair", marker: "waist_height", category: "method_mismatch", reasonCode: "waist_height:method_changed" },
      { participantId: "p1", alias: "Alex", marker: "hba1c", category: "missing", reasonCode: "hba1c:hba1c_evidence_missing" },
      { participantId: "p1", alias: "Alex", marker: "sleep", category: "missing", reasonCode: "sleep:sleep_timing_incomplete" },
    ]);
    expect(JSON.stringify(issues)).not.toMatch(/value|unit|payload/i);
  });

  it("ignores unrelated reason codes and deduplicates repeated categories", () => {
    expect(projectEvidenceIssues({
      snapshots: [{ participantId: "p1", alias: "Alex", reasonCodes: ["profile_missing", "vo2:method_changed", "vo2:method_changed"] }],
    })).toEqual([{ participantId: "p1", alias: "Alex", marker: "vo2", category: "method_mismatch", reasonCode: "vo2:method_changed" }]);
  });

  it("gives every reason code the calculation can emit a category or lists it as deliberately ignored", () => {
    // Literal codes are read from the files that emit them, so a new code fails here until it is classified.
    const emitters = ["calculation/participant.ts", "evidence/aggregation.ts", "evidence/comparability.ts", "scoring/markers.ts", "policies/references.ts"];
    const literal = emitters.flatMap((file) => [...readFileSync(`src/domain/${file}`, "utf8").matchAll(/(?:provisional|withheld|reasons\.push)\("([a-z0-9_]+)"\)|reason: "([a-z0-9_]+)"/g)].map((match) => match[1] ?? match[2]!));
    expect(literal.length).toBeGreaterThan(30);
    const markers: MarkerKey[] = ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"];
    // Codes built from templates: the engine's per-marker codes and the scoring-window expiry code.
    const templated = [...markers.map((marker) => `${marker}_evidence_expired`), "baseline_missing", "current_missing", "not_comparable"];
    const unclassified = [...new Set([...literal, ...templated])].filter((code) => evidenceIssueCategory(code) === undefined);
    expect(unclassified).toEqual([]);
  });

  it("classifies the engine's coverage codes as before", () => {
    expect(evidenceIssueCategory("required_marker_missing:vo2")).toBe("missing");
    expect(evidenceIssueCategory("below_minimum:3_of_5")).toBe("ignored");
  });
});
