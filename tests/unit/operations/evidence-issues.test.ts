import { describe, expect, it } from "vitest";

import { projectEvidenceIssues } from "@/domain/operations/evidence-issues";

describe("evidence operations projection", () => {
  it("uses calculation reasons and distinguishes stale evidence without exposing values", () => {
    const issues = projectEvidenceIssues({
      endpointStartsOn: "2026-03-01",
      snapshots: [
        { participantId: "p1", alias: "Alex", reasonCodes: ["vo2:vo2_evidence_missing", "sleep:sleep_timing_incomplete"] },
        { participantId: "p2", alias: "Blair", reasonCodes: ["waist_height:method_changed", "body_fat:device_changed"] },
      ],
      latestCaptures: [{ participantId: "p1", marker: "vo2", capturedAt: new Date("2026-01-10T00:00:00Z") }],
    });
    expect(issues).toEqual([
      { participantId: "p2", alias: "Blair", marker: "body_fat", category: "device_mismatch", reasonCode: "body_fat:device_changed" },
      { participantId: "p2", alias: "Blair", marker: "waist_height", category: "method_mismatch", reasonCode: "waist_height:method_changed" },
      { participantId: "p1", alias: "Alex", marker: "sleep", category: "missing", reasonCode: "sleep:sleep_timing_incomplete" },
      { participantId: "p1", alias: "Alex", marker: "vo2", category: "stale", reasonCode: "vo2:vo2_evidence_missing" },
    ]);
    expect(JSON.stringify(issues)).not.toMatch(/value|unit|payload/i);
  });

  it("ignores unrelated reason codes and deduplicates repeated categories", () => {
    expect(projectEvidenceIssues({
      endpointStartsOn: "2026-03-01",
      snapshots: [{ participantId: "p1", alias: "Alex", reasonCodes: ["profile_missing", "vo2:method_changed", "vo2:method_changed"] }],
      latestCaptures: [],
    })).toEqual([{ participantId: "p1", alias: "Alex", marker: "vo2", category: "method_mismatch", reasonCode: "vo2:method_changed" }]);
  });
});
