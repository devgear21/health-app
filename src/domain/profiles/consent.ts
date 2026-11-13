export type ConsentPurpose = "participation" | "health_data_processing" | "evidence_files";
export type ConsentDecision = "acknowledged" | "granted" | "withdrawn";

export function latestConsentDecisions(events: readonly {
  purpose: ConsentPurpose;
  decision: ConsentDecision;
  occurredAt: Date;
}[]): Partial<Record<ConsentPurpose, ConsentDecision>> {
  const latest = new Map<ConsentPurpose, { decision: ConsentDecision; occurredAt: Date }>();
  for (const event of events) {
    const current = latest.get(event.purpose);
    if (!current || event.occurredAt.getTime() > current.occurredAt.getTime()) latest.set(event.purpose, event);
  }
  return Object.fromEntries([...latest].map(([purpose, event]) => [purpose, event.decision]));
}

// Withdrawing health-data consent stops all scoring of that participant's evidence, including readings submitted before it.
export function healthDataWithdrawnAt(events: Parameters<typeof latestConsentDecisions>[0], cutoff: Date): boolean {
  const known = events.filter((event) => event.occurredAt.getTime() <= cutoff.getTime());
  return latestConsentDecisions(known).health_data_processing === "withdrawn";
}
