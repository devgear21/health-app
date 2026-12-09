"use client";

import { useState } from "react";

import { formatDateTime } from "@/domain/dates";
import { canSupply, providerLabels, providerMarkers, syncedMarkerLabels, syncedMarkers, type Provider, type SyncedMarker } from "@/domain/integrations/marker-source";
import type { WhoopConnectOutcome } from "@/contracts/devices";
import { usePostAndRefresh } from "@/ui/use-post-and-refresh";

export type DeviceCard = { provider: Provider; connected: boolean; lastSyncedAt: string | null; supplies: SyncedMarker[] };

/** What the Devices card says after the WHOOP connect round trip (`?whoop=` from the callback route). */
const whoopOutcomeMessages: Record<WhoopConnectOutcome, string> = {
  connected: "WHOOP connected. Your last 30 days of sleep and resting heart rate will arrive within a few minutes.",
  denied: "WHOOP wasn't connected: access wasn't approved.",
  expired: "That WHOOP connection attempt expired. Press Connect to try again.",
  in_use: "That WHOOP account is already connected to another member.",
  failed: "WHOOP couldn't be connected just now. Try again in a few minutes.",
};

const markerList = (markers: readonly SyncedMarker[]) => markers.map((marker) => syncedMarkerLabels[marker]).join(", ");

/** The Devices section of the "You" tab: one card per enabled provider, and a source picker where two could supply a marker. */
export function DevicesSection({ devices, whoopOutcome, syncPaused }: { devices: DeviceCard[]; whoopOutcome?: WhoopConnectOutcome; syncPaused: boolean }) {
  const { post, pending } = usePostAndRefresh();
  const [message, setMessage] = useState(whoopOutcome ? whoopOutcomeMessages[whoopOutcome] : "");
  const connected = devices.filter((device) => device.connected);
  const contested = syncedMarkers.filter((marker) => connected.filter((device) => canSupply(device.provider, marker)).length > 1);

  async function disconnect(provider: Provider) {
    if (!window.confirm(`Disconnect ${providerLabels[provider]}? New readings stop arriving; the ones already saved stay.`)) return;
    const response = await post(`/api/profile/devices/${provider}/disconnect`, {});
    setMessage(response?.ok ? `${providerLabels[provider]} disconnected. Your saved readings are kept.` : `${providerLabels[provider]} could not be disconnected. Try again.`);
  }

  async function chooseSource(marker: SyncedMarker, provider: Provider) {
    if (!window.confirm(`Take ${syncedMarkerLabels[marker].toLowerCase()} from ${providerLabels[provider]}? Its baseline restarts, because readings from different devices can't be compared.`)) return;
    const response = await post("/api/profile/devices/marker-source", { marker, provider });
    if (!response?.ok) { setMessage("That source could not be saved. Try again."); return; }
    // Apple can't be pulled from the server: the participant re-sends the last 30 days from their phone.
    const backfill = provider === "apple_hae" ? " In Health Auto Export, run “Export now” for the last 30 days." : " Its last 30 days from WHOOP will arrive within a few minutes.";
    setMessage(`${syncedMarkerLabels[marker]} now comes from ${providerLabels[provider]}. Its baseline restarts from here.${backfill}`);
  }

  return (
    <section className="you-section" aria-labelledby="devices-heading">
      <p className="section-lead">Wearables</p>
      <h2 id="devices-heading">Devices</h2>
      <p className="notice" aria-live="polite">{message}</p>
      {syncPaused && connected.length > 0 && <p className="notice" role="status">
        Syncing is paused while health-data consent is withdrawn, and nothing new is saved.
        {connected.some((device) => device.provider === "whoop") && " Grant it again and WHOOP re-sends your last 30 days."}
        {connected.some((device) => device.provider === "apple_hae") && " Grant it again, then run “Export now” in Health Auto Export for the last 30 days."}
      </p>}
      <div className="list-card">
        {devices.map((device) => <article className="list-row" key={device.provider}>
          <span>
            <strong>{providerLabels[device.provider]} <span className={`status ${device.connected ? "active" : "expired"}`}>{device.connected ? "connected" : "not connected"}</span></strong>
            <small>{device.connected
              ? <>{device.supplies.length ? `Supplies ${markerList(device.supplies)}` : "Supplies nothing right now"} · {device.lastSyncedAt ? `Last synced ${formatDateTime(device.lastSyncedAt)}` : "Not synced yet"}</>
              : `Can supply ${markerList(providerMarkers[device.provider])}`}</small>
          </span>
          {device.connected && <button className="text-button danger" disabled={pending} onClick={() => disconnect(device.provider)} type="button">Disconnect</button>}
          {!device.connected && device.provider === "whoop" && <a className="button ghost" href="/api/integrations/whoop/connect">Connect</a>}
        </article>)}
      </div>
      {contested.length > 0 && <div className="panel" style={{ marginTop: ".75rem" }}>
        <p className="quiet" style={{ marginTop: 0 }}>Each marker takes readings from one device. Switching restarts that marker&apos;s baseline.</p>
        <div className="form-stack" style={{ marginTop: 0 }}>
          {contested.map((marker) => {
            const current = connected.find((device) => device.supplies.includes(marker))?.provider;
            return <label key={marker}>{syncedMarkerLabels[marker]}<select value={current} disabled={pending} onChange={(event) => chooseSource(marker, event.target.value as Provider)}>
              {connected.filter((device) => canSupply(device.provider, marker)).map((device) => <option key={device.provider} value={device.provider}>{providerLabels[device.provider]}</option>)}
            </select></label>;
          })}
        </div>
      </div>}
      <p className="privacy-note">Manual entry stays open for every marker.</p>
    </section>
  );
}
