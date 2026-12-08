import { and, desc, eq, notExists } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { measurements, memberships, participants } from "@/server/db/schema";
import { currentConsentDecisions } from "@/server/services/consent-state";
import { markerSourcePrefill } from "@/server/services/device-connections";
import { isSyncedMarker, providerLabels } from "@/domain/integrations/marker-source";
import { AppBar } from "@/ui/app-bar";
import { Icon } from "@/ui/icons";
import { MarkerArt, type ArtName } from "@/ui/marker-art";
import { scoredMarkerFor } from "@/domain/policies/markers";

import { markerOptions, type Marker } from "./form-entries";
import { MeasurementForm } from "./measurement-form";

const hints: Record<Marker, string> = {
  waist_circumference: "Tape at your waist midpoint",
  resting_heart_rate: "From your watch, or 3 mornings",
  hba1c: "From a lab report",
  body_fat: "Same method each time",
  vo2_max: "Lab, treadmill or watch",
  sleep: "Times from your wearable",
  body_weight: "Shown, not scored",
};
const art = (marker: Marker): ArtName => scoredMarkerFor(marker) ?? "body_weight";
const order: Marker[] = ["waist_circumference", "resting_heart_rate", "hba1c", "body_fat", "vo2_max", "sleep", "body_weight"];
const isMarker = (value: unknown): value is Marker => markerOptions.some(([key]) => key === value);
const successor = alias(measurements, "successor");

function lastValue(payload: unknown, unit: string): string | null {
  if (!payload || typeof payload !== "object") return null;
  const values = payload as Record<string, unknown>;
  const value = values.value ?? values.duration;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const shownUnit = unit === "hours" ? "h" : unit;
  return `${value}${shownUnit === "%" ? "%" : shownUnit ? ` ${shownUnit}` : ""}`;
}

export default async function NewMeasurementPage(props: { searchParams: Promise<{ marker?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [profile] = await db.select({ id: participants.id, status: memberships.status, timeZone: participants.timeZone })
    .from(participants).innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId),
    )).where(eq(participants.userId, session.user.id)).limit(1);
  if (!profile || profile.status !== "active") redirect("/profile/settings");
  const requested = (await props.searchParams).marker;
  const chosen = isMarker(requested) ? requested : null;
  const [decisions, source, recent] = await Promise.all([
    currentConsentDecisions(profile.id),
    chosen && isSyncedMarker(chosen) ? markerSourcePrefill(profile.id, chosen) : Promise.resolve(null),
    // The latest current reading of each marker, however many readings of other markers came after it.
    chosen ? Promise.resolve([]) : db.selectDistinctOn([measurements.marker], { marker: measurements.marker, originalPayload: measurements.originalPayload, originalUnit: measurements.originalUnit })
      .from(measurements).where(and(eq(measurements.participantId, profile.id), notExists(db.select({ id: successor.id }).from(successor).where(eq(successor.supersedesId, measurements.id)))))
      .orderBy(measurements.marker, desc(measurements.capturedAt), desc(measurements.createdAt)),
  ]);
  const consented = decisions.health_data_processing === "granted";
  const last = new Map<string, string>();
  for (const row of recent) { const shown = lastValue(row.originalPayload, row.originalUnit); if (shown) last.set(row.marker, shown); }
  const label = (marker: Marker) => marker === "body_weight" ? "Weight" : markerOptions.find(([key]) => key === marker)![1];

  return (
    <><AppBar active="add" /><main className="settings-shell measurement-shell">
      {!consented ? <section className="panel empty-state"><h1>Health-data consent needed</h1><p>Grant health-data processing consent in You before logging readings.</p><Link className="button primary" href="/profile/settings">Open privacy settings</Link></section>
        : chosen ? <>
          <Link className="back-link" href="/measurements/new"><Icon name="chevron-left" size={18} />All markers</Link>
          <header className="log-form-head"><div><h1>{label(chosen)}</h1><p className="meta">{hints[chosen]}</p></div><MarkerArt name={art(chosen)} size={64} /></header>
          <section className="log-form"><MeasurementForm key={chosen} initialTimeZone={profile.timeZone} marker={chosen} source={source ? { name: providerLabels[source.provider], ...source.prefill } : undefined} /></section>
          <p className="quiet" style={{ marginTop: "1rem" }}>Readings count from the next update. Unusual values or big jumps are checked by a reviewer first.</p>
        </> : <>
          <header className="page-header"><p className="lead is-greeting">What are you</p><h1>logging today?</h1></header>
          <div className="log-zone"><span className="glow" aria-hidden="true" /><span className="glow" aria-hidden="true" /><ul className="log-grid">
            {order.map((marker) => <li key={marker} className={marker === "body_weight" ? "is-wide" : undefined}><Link className="log-card" href={`/measurements/new?marker=${marker}`}>
              <strong>{label(marker)}</strong><span>{hints[marker]}</span>
              <small>{last.has(marker) ? <>Last <b>{last.get(marker)}</b></> : "Nothing logged yet"}</small>
            </Link></li>)}
          </ul></div>
          <p className="meta" style={{ marginTop: "1.25rem" }}>Have a lab report? <Link href="/evidence-files/new">Attach it</Link> to mark a reading verified.</p>
        </>}
    </main></>
  );
}
