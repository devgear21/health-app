import { describe, expect, it } from "vitest";

import { projectEvidenceIssues } from "@/domain/operations/evidence-issues";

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
});
