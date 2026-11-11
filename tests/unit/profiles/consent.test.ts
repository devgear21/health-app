import { describe, expect, it } from "vitest";

import { latestConsentDecisions } from "@/domain/profiles/consent";

describe("append-only consent state", () => {
  it("uses the latest event per purpose without rewriting history", () => {
    const state = latestConsentDecisions([
      { purpose: "participation", decision: "acknowledged", occurredAt: new Date("2026-01-01") },
      { purpose: "health_data_processing", decision: "granted", occurredAt: new Date("2026-01-01") },
      { purpose: "health_data_processing", decision: "withdrawn", occurredAt: new Date("2026-02-01") },
    ]);
    expect(state).toEqual({ participation: "acknowledged", health_data_processing: "withdrawn" });
  });

  it("is independent of submission order", () => {
    const events = [
      { purpose: "evidence_files", decision: "withdrawn", occurredAt: new Date("2026-03-01") },
      { purpose: "evidence_files", decision: "granted", occurredAt: new Date("2026-02-01") },
    ] as const;
    expect(latestConsentDecisions(events)).toEqual({ evidence_files: "withdrawn" });
  });
});
