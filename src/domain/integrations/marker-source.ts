/**
 * Marker Source rules (ADR 0006): which Device Connection supplies each marker that a wearable can record.
 * Pure: callers pass the participant's active connections and saved choices.
 */

export const providers = ["whoop", "apple_hae"] as const;
export type Provider = (typeof providers)[number];

/** Measurement kinds a Device Connection can supply. Waist and HbA1c stay manual-only. */
export const syncedMarkers = ["vo2_max", "resting_heart_rate", "sleep", "body_fat", "body_weight"] as const;
export type SyncedMarker = (typeof syncedMarkers)[number];

export const providerMarkers: Record<Provider, readonly SyncedMarker[]> = {
  whoop: ["resting_heart_rate", "sleep"],
  apple_hae: ["vo2_max", "resting_heart_rate", "sleep", "body_fat", "body_weight"],
};

/** The provider that supplies a marker by default when more than one connection could. */
const preferredProvider: Record<SyncedMarker, Provider> = {
  vo2_max: "apple_hae",
  resting_heart_rate: "whoop",
  sleep: "whoop",
  body_fat: "apple_hae",
  body_weight: "apple_hae",
};

export type ActiveConnection = { id: string; provider: Provider };
export type MarkerSourceChoice = { marker: string; connectionId: string };
export type MarkerSources = Partial<Record<SyncedMarker, string>>;

export const isSyncedMarker = (value: unknown): value is SyncedMarker => typeof value === "string" && (syncedMarkers as readonly string[]).includes(value);
export const canSupply = (provider: Provider, marker: string) => (providerMarkers[provider] as readonly string[]).includes(marker);

/** The connection id supplying each marker: the participant's choice when it still applies, otherwise the default. */
export function resolveMarkerSources(connections: readonly ActiveConnection[], choices: readonly MarkerSourceChoice[]): MarkerSources {
  const sources: MarkerSources = {};
  for (const marker of syncedMarkers) {
    const able = connections.filter((connection) => canSupply(connection.provider, marker));
    if (!able.length) continue;
    const chosen = choices.find((choice) => choice.marker === marker && able.some((connection) => connection.id === choice.connectionId));
    sources[marker] = chosen?.connectionId ?? (able.find((connection) => connection.provider === preferredProvider[marker]) ?? able[0]!).id;
  }
  return sources;
}

export type SwitchResult = { ok: true; baselineRestarts: boolean } | { ok: false; reason: "not_connected" | "cannot_supply" };

/** Whether a marker may move to a connection, and whether that restarts its baseline (a new source is a new device). */
export function switchMarkerSource(connections: readonly ActiveConnection[], choices: readonly MarkerSourceChoice[], marker: SyncedMarker, connectionId: string): SwitchResult {
  const target = connections.find((connection) => connection.id === connectionId);
  if (!target) return { ok: false, reason: "not_connected" };
  if (!canSupply(target.provider, marker)) return { ok: false, reason: "cannot_supply" };
  const current = resolveMarkerSources(connections, choices)[marker];
  return { ok: true, baselineRestarts: current !== undefined && current !== connectionId };
}

/** The one method a synced measurement of each marker records. */
export const syncedMethods: Record<SyncedMarker, string> = {
  vo2_max: "Wearable estimate",
  resting_heart_rate: "Wearable 30-day average",
  sleep: "Wearable",
  body_fat: "BIA / smart scale",
  body_weight: "Scale",
};

/** The device a provider records for a marker; null where it is the scale's own source name. */
export function fixedDevice(provider: Provider, marker: SyncedMarker): string | null {
  if (marker === "body_fat" || marker === "body_weight") return null;
  return provider === "whoop" ? "WHOOP" : "Apple Watch";
}

/**
 * The server-side method check for synced measurements; manual entry is not checked this way. Adapters must send the
 * device already normalised: every Apple Watch as plain "Apple Watch" (ADR 0006), keeping the raw name in `sourcePayload`.
 */
export function checkSyncedMethod(provider: Provider, marker: string, method: string, deviceModel: string): boolean {
  if (!isSyncedMarker(marker) || !canSupply(provider, marker) || method !== syncedMethods[marker]) return false;
  const device = fixedDevice(provider, marker);
  return device === null ? deviceModel.trim().length > 0 : deviceModel === device;
}

export type ManualPrefill = { method: string; deviceModel: string | undefined };

/** What the manual form pre-fills for a marker with a Marker Source, so a typed-in reading stays comparable. */
export function manualPrefill(provider: Provider, marker: SyncedMarker, latestSourceDevice: string | null): ManualPrefill {
  return { method: syncedMethods[marker], deviceModel: fixedDevice(provider, marker) ?? latestSourceDevice ?? undefined };
}

/** True when a manual entry's method or device would not be comparable with the Marker Source's readings. */
export function manualEntryBreaksComparability(prefill: ManualPrefill, entry: { method: string; deviceModel?: string }): boolean {
  if (entry.method !== prefill.method) return true;
  return prefill.deviceModel !== undefined && (entry.deviceModel ?? "").trim() !== prefill.deviceModel;
}

export const providerLabels: Record<Provider, string> = { whoop: "WHOOP", apple_hae: "Apple Health" };
export const syncedMarkerLabels: Record<SyncedMarker, string> = { vo2_max: "VO₂ max", resting_heart_rate: "Resting heart rate", sleep: "Sleep", body_fat: "Body fat", body_weight: "Body weight" };
