import { describe, expect, it } from "vitest";

import { structuredImportColumns } from "@/contracts/imports";
import { createSeasonInput } from "@/contracts/seasons";
import { normalizeManualMeasurement } from "@/domain/evidence/manual-normalization";
import { selectEvidenceInWindow } from "@/domain/evidence/selection";
import { parseStructuredMeasurementCsv } from "@/domain/imports/structured-csv";
import { projectEvidenceIssues } from "@/domain/operations/evidence-issues";
import { checkScoringForm, formValuesFromRules, rulesFromForm } from "@/domain/policies/scoring-form";

const pid = "10000000-0000-4000-8000-000000000001";
const header = structuredImportColumns.join(",");
const row = (marker: string, value: string, unit: string, method = "Laboratory test", id = "e1") =>
  `health-measurements-v2,${pid},${id},2026-03-20T08:00:00Z,Etc/UTC,${marker},${value},${unit},${method},Dev`;

describe("bug hunt: evidence and intake", () => {
  // BUG EVID-1: the CSV import ignores the unit column for vo2_max and body_fat and hard-codes the canonical unit.
  it.fails("EVID-1a rejects a vo2_max row whose unit is not ml/kg/min", () => {
    const result = parseStructuredMeasurementCsv([header, row("vo2_max", "3200", "ml/min")].join("\n"));
    expect(result.rows).toEqual([]);
    expect(result.failures).toEqual([{ line: 2, code: "invalid_measurement" }]);
  });

  // BUG EVID-1: same defect for body fat: fat mass in kg is accepted as a percentage.
  it.fails("EVID-1b rejects a body_fat row whose unit is kg", () => {
    const result = parseStructuredMeasurementCsv([header, row("body_fat", "18", "kg", "DEXA")].join("\n"));
    expect(result.rows).toEqual([]);
    expect(result.failures).toEqual([{ line: 2, code: "invalid_measurement" }]);
  });

  // BUG EVID-2: rows that normalization rejects as impossible (zero value, sleep > 24 h) pass the parser as valid rows.
  it.fails("EVID-2 reports impossible values as invalid_measurement at parse time", () => {
    const csv = [header, row("resting_heart_rate", "0", "bpm", "Manual pulse on waking", "a"), row("sleep", "1500", "minutes", "Wearable", "b")].join("\n");
    const result = parseStructuredMeasurementCsv(csv);
    for (const parsed of result.rows) expect(() => normalizeManualMeasurement(parsed.input.measurement)).not.toThrow();
    expect(result.failures).toEqual([{ line: 2, code: "invalid_measurement" }, { line: 3, code: "invalid_measurement" }]);
  });

  // BUG EVID-3: characters after a closing quote are silently glued onto the field, while characters before an opening quote are rejected.
  it.fails("EVID-3 rejects text after a closing quote as malformed CSV", () => {
    const csv = [header, row("vo2_max", "42", "ml/kg/min", '"Laboratory test"x')].join("\n");
    expect(() => parseStructuredMeasurementCsv(csv)).toThrowError(expect.objectContaining({ code: "invalid_csv" }));
  });

  // BUG EVID-4: the operations evidence-issue projection drops the waist marker's "not enough readings" reason.
  it.fails("EVID-4 lists a waist marker with too few readings as missing evidence", () => {
    const issues = projectEvidenceIssues({ snapshots: [{ participantId: "p1", alias: "Alex", reasonCodes: ["waist_height:waist_required_readings"] }] });
    expect(issues).toEqual([{ participantId: "p1", alias: "Alex", marker: "waist_height", category: "missing", reasonCode: "waist_height:waist_required_readings" }]);
  });

  // BUG EVID-4b: waist protocol (method) mismatch is not reported as a method mismatch.
  it.fails("EVID-4b lists a waist protocol mismatch as a method mismatch", () => {
    const issues = projectEvidenceIssues({ snapshots: [{ participantId: "p1", alias: "Alex", reasonCodes: ["waist_height:waist_protocol_mismatch"] }] });
    expect(issues.map((issue) => issue.category)).toEqual(["method_mismatch"]);
  });

  // BUG EVID-5: checkScoringForm trims numbers, so " 25" passes validation, but rulesFromForm does not trim and throws.
  it.fails("EVID-5 saves a form whose weight has surrounding whitespace once it passes the checks", () => {
    const base = {
      weights: { vo2: "25", waist_height: "20", hba1c: "15", resting_heart_rate: "15", body_fat: "15", sleep: "10" },
      activeMarkers: ["vo2", "waist_height", "hba1c", "resting_heart_rate", "body_fat", "sleep"], minimumMarkers: 5, requiredMarkers: ["vo2"],
      healthShare: "70", improvementShare: "30", progressMode: "protected", progressGap: "20", maintenanceCredit: "25",
    };
    const values = formValuesFromRules(base);
    const edited = { ...values, weights: { ...values.weights, vo2: "25 " }, healthShare: " 70" };
    expect(checkScoringForm(edited)).toEqual([]);
    expect(() => rulesFromForm(edited, base)).not.toThrow();
  });

  // BUG EVID-6: season dates only match a YYYY-MM-DD shape, so impossible calendar dates pass the contract.
  it.fails("EVID-6 rejects impossible calendar dates for a season", () => {
    const result = createSeasonInput.safeParse({
      groupId: pid, configId: pid, name: "S", startsOn: "2026-02-30", endsOn: "2026-13-45",
      baselineStartsOn: "2026-02-30", baselineEndsOn: "2026-02-31", correlationId: pid,
    });
    expect(result.success).toBe(false);
  });

  // BUG EVID-7: selectEvidenceInWindow filters by instant but sorts by raw string, so mixed offsets come out out of time order.
  it.fails("EVID-7 orders selected evidence by instant when offsets differ", () => {
    const candidates = [
      { id: "a", capturedAt: "2026-03-20T08:00:00+05:00", submittedAt: "x", reviewEligible: true, superseded: false }, // 03:00Z
      { id: "b", capturedAt: "2026-03-20T04:00:00Z", submittedAt: "x", reviewEligible: true, superseded: false }, // 04:00Z
    ];
    const selected = selectEvidenceInWindow(candidates, "2026-03-19T00:00:00Z", "2026-03-21T00:00:00Z");
    expect(selected.map((c) => c.id)).toEqual(["a", "b"]);
  });
});
