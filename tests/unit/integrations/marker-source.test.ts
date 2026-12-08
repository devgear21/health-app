import { describe, expect, it } from "vitest";

import { checkSyncedMethod, manualEntryBreaksComparability, manualPrefill, resolveMarkerSources, switchMarkerSource } from "@/domain/integrations/marker-source";

const whoop = { id: "whoop-1", provider: "whoop" as const };
const apple = { id: "apple-1", provider: "apple_hae" as const };

describe("resolveMarkerSources", () => {
  it("lets a single connection supply every marker it can", () => {
    expect(resolveMarkerSources([whoop], [])).toEqual({ resting_heart_rate: "whoop-1", sleep: "whoop-1" });
    expect(resolveMarkerSources([apple], [])).toEqual({ vo2_max: "apple-1", resting_heart_rate: "apple-1", sleep: "apple-1", body_fat: "apple-1", body_weight: "apple-1" });
  });

  it("defaults to WHOOP for resting heart rate and sleep and Apple for the rest when both are connected", () => {
    expect(resolveMarkerSources([apple, whoop], [])).toEqual({ vo2_max: "apple-1", resting_heart_rate: "whoop-1", sleep: "whoop-1", body_fat: "apple-1", body_weight: "apple-1" });
  });

  it("uses the participant's choice over the default", () => {
    expect(resolveMarkerSources([apple, whoop], [{ marker: "sleep", connectionId: "apple-1" }]).sleep).toBe("apple-1");
  });

  it("ignores a choice of a connection that is gone or cannot supply the marker", () => {
    expect(resolveMarkerSources([apple], [{ marker: "sleep", connectionId: "whoop-1" }]).sleep).toBe("apple-1");
    expect(resolveMarkerSources([apple, whoop], [{ marker: "vo2_max", connectionId: "whoop-1" }]).vo2_max).toBe("apple-1");
  });

  it("gives no source to a marker no connection can supply", () => {
    expect(resolveMarkerSources([], [])).toEqual({});
  });
});

describe("switchMarkerSource", () => {
  it("warns that the baseline restarts when the marker moves to another connection", () => {
    expect(switchMarkerSource([apple, whoop], [], "sleep", "apple-1")).toEqual({ ok: true, baselineRestarts: true });
  });

  it("does not warn when the chosen connection already supplies the marker", () => {
    expect(switchMarkerSource([apple, whoop], [], "sleep", "whoop-1")).toEqual({ ok: true, baselineRestarts: false });
  });

  it("refuses a connection that is not connected or cannot supply the marker", () => {
    expect(switchMarkerSource([apple], [], "sleep", "whoop-1")).toEqual({ ok: false, reason: "not_connected" });
    expect(switchMarkerSource([apple, whoop], [], "vo2_max", "whoop-1")).toEqual({ ok: false, reason: "cannot_supply" });
  });
});

describe("checkSyncedMethod", () => {
  it("accepts the method and device each provider records", () => {
    expect(checkSyncedMethod("whoop", "resting_heart_rate", "Wearable 30-day average", "WHOOP")).toBe(true);
    expect(checkSyncedMethod("apple_hae", "sleep", "Wearable", "Apple Watch")).toBe(true);
    expect(checkSyncedMethod("apple_hae", "vo2_max", "Wearable estimate", "Apple Watch")).toBe(true);
    expect(checkSyncedMethod("apple_hae", "body_fat", "BIA / smart scale", "Withings Body+")).toBe(true);
    expect(checkSyncedMethod("apple_hae", "body_weight", "Scale", "Withings Body+")).toBe(true);
  });

  it("rejects another method, a device the provider would not record, or a marker it cannot supply", () => {
    expect(checkSyncedMethod("whoop", "resting_heart_rate", "Manual pulse on waking", "WHOOP")).toBe(false);
    expect(checkSyncedMethod("whoop", "sleep", "Wearable", "Apple Watch")).toBe(false);
    expect(checkSyncedMethod("apple_hae", "sleep", "Wearable", "Apple Watch Series 9")).toBe(false);
    expect(checkSyncedMethod("apple_hae", "body_fat", "BIA / smart scale", " ")).toBe(false);
    expect(checkSyncedMethod("whoop", "vo2_max", "Wearable estimate", "WHOOP")).toBe(false);
  });
});

describe("manual entry against a Marker Source", () => {
  it("pre-fills the method and device the source records", () => {
    expect(manualPrefill("whoop", "sleep", null)).toEqual({ method: "Wearable", deviceModel: "WHOOP" });
    expect(manualPrefill("apple_hae", "vo2_max", null)).toEqual({ method: "Wearable estimate", deviceModel: "Apple Watch" });
  });

  it("uses the device of the source's latest reading where the provider does not fix one", () => {
    expect(manualPrefill("apple_hae", "body_fat", "Withings Body+")).toEqual({ method: "BIA / smart scale", deviceModel: "Withings Body+" });
    expect(manualPrefill("apple_hae", "body_fat", null)).toEqual({ method: "BIA / smart scale", deviceModel: undefined });
  });

  it("warns only when the entry would not be comparable with the source", () => {
    const prefill = { method: "Wearable", deviceModel: "WHOOP" };
    expect(manualEntryBreaksComparability(prefill, { method: "Wearable", deviceModel: "WHOOP" })).toBe(false);
    expect(manualEntryBreaksComparability(prefill, { method: "Wearable", deviceModel: " WHOOP " })).toBe(false);
    expect(manualEntryBreaksComparability(prefill, { method: "Sleep diary", deviceModel: "WHOOP" })).toBe(true);
    expect(manualEntryBreaksComparability(prefill, { method: "Wearable", deviceModel: "Oura" })).toBe(true);
    expect(manualEntryBreaksComparability({ method: "BIA / smart scale", deviceModel: undefined }, { method: "BIA / smart scale", deviceModel: "Withings" })).toBe(false);
  });
});
