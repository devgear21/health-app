import { describe, expect, it } from "vitest";

import { expiriesFromTrace, expiryNoticeText, noticeFromRow } from "@/domain/scheduling/expiry-notices";

describe("expiry dates from a stored calculation", () => {
  it("reads each current marker's expiry date and whether it has already expired", () => {
    const trace = {
      status: "provisional", reasons: ["hba1c_evidence_expired"],
      evidence: {
        baseline: { hba1c: { expiresOn: "2026-05-01", reasons: [] } },
        current: {
          vo2: { selectedIds: ["m1"], eligibility: "eligible", reasons: [], expiresOn: "2026-09-02", expiryWindowDays: 14 },
          hba1c: { selectedIds: [], eligibility: "provisional", reasons: ["hba1c_evidence_expired"], expiresOn: "2026-08-17" },
          sleep: { selectedIds: [], eligibility: "provisional", reasons: ["sleep_insufficient_evidence"] },
        },
      },
    };
    expect(expiriesFromTrace(trace, { participantId: "p-1", seasonId: "s-1" })).toEqual([
      { participantId: "p-1", seasonId: "s-1", marker: "vo2", expiresOn: "2026-09-02", expired: false, windowDays: 14 },
      { participantId: "p-1", seasonId: "s-1", marker: "hba1c", expiresOn: "2026-08-17", expired: true },
    ]);
  });

  it("reads nothing from a calculation stored without evidence", () => {
    expect(expiriesFromTrace({ status: "provisional", reasons: ["health_data_consent_withdrawn"] }, { participantId: "p-1", seasonId: "s-1" })).toEqual([]);
  });
});

describe("in-app expiry notices", () => {
  it("warns which marker stops counting and when", () => {
    expect(expiryNoticeText({ kind: "warning", marker: "hba1c", expiresOn: "2026-08-17" }))
      .toBe("Your HbA1c reading stops counting on 17 Aug. Add a new one to keep it in your score.");
  });

  it("builds a notice from a stored row, and skips a row whose kind is not one the app knows", () => {
    const row = { id: "n-1", kind: "warning", marker: "hba1c", expiresOn: "2026-08-17", mode: "simulation" as const };
    expect(noticeFromRow(row)).toEqual({ id: "n-1", kind: "warning", text: "Your HbA1c reading stops counting on 17 Aug. Add a new one to keep it in your score.", simulation: true });
    expect(noticeFromRow({ ...row, kind: "reminder" })).toBeNull();
  });

  it("says on the day that the marker no longer counts", () => {
    expect(expiryNoticeText({ kind: "expired", marker: "vo2", expiresOn: "2026-08-17" }))
      .toBe("Your VO₂ max reading stopped counting on 17 Aug. It stays in your history; add a new one to count it again.");
  });
});
