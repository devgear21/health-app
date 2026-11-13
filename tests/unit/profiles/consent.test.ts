import { describe, expect, it } from "vitest";

import { healthDataWithdrawnAt, latestConsentDecisions } from "@/domain/profiles/consent";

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

describe("health-data consent at a calculation cutoff", () => {
  const granted = { purpose: "health_data_processing", decision: "granted", occurredAt: new Date("2027-01-01T00:00:00Z") } as const;
  const withdrawn = { purpose: "health_data_processing", decision: "withdrawn", occurredAt: new Date("2027-03-31T12:00:00Z") } as const;

  it("is withdrawn when the latest decision on or before the cutoff is a withdrawal", () => {
    expect(healthDataWithdrawnAt([granted, withdrawn], new Date("2027-04-01T06:00:00Z"))).toBe(true);
  });

  it("ignores withdrawals after the cutoff and re-grants after a withdrawal", () => {
    expect(healthDataWithdrawnAt([granted, withdrawn], new Date("2027-03-01T00:00:00Z"))).toBe(false);
    const regranted = { ...granted, occurredAt: new Date("2027-03-31T13:00:00Z") };
    expect(healthDataWithdrawnAt([granted, withdrawn, regranted], new Date("2027-04-01T06:00:00Z"))).toBe(false);
  });

  it("ignores other purposes", () => {
    expect(healthDataWithdrawnAt([granted, { ...withdrawn, purpose: "evidence_files" }], new Date("2027-04-01T06:00:00Z"))).toBe(false);
  });
});
