export type ConsentPurpose = "participation" | "health_data_processing" | "evidence_files";
export type ConsentDecision = "acknowledged" | "granted" | "withdrawn";

/** Which decision wins when two share an instant. Withdrawn is the safe answer, so it beats the others. */
const tieRank: Record<ConsentDecision, number> = { acknowledged: 0, granted: 1, withdrawn: 2 };
type DatedDecision = { decision: ConsentDecision; occurredAt: Date };
const supersedes = (event: DatedDecision, current: DatedDecision) =>
  (event.occurredAt.getTime() - current.occurredAt.getTime() || tieRank[event.decision] - tieRank[current.decision]) > 0;

/** Each purpose's latest decision. Independent of input order: on an `occurredAt` tie, withdrawn wins. */
export function latestConsentDecisions(events: readonly {
  purpose: ConsentPurpose;
  decision: ConsentDecision;
  occurredAt: Date;
}[]): Partial<Record<ConsentPurpose, ConsentDecision>> {
  const latest = new Map<ConsentPurpose, DatedDecision>();
  for (const event of events) {
    const current = latest.get(event.purpose);
    if (!current || supersedes(event, current)) latest.set(event.purpose, event);
  }
  return Object.fromEntries([...latest].map(([purpose, event]) => [purpose, event.decision]));
}

// Withdrawing health-data consent stops all scoring of that participant's evidence, including readings submitted before it.
export function healthDataWithdrawnAt(events: Parameters<typeof latestConsentDecisions>[0], cutoff: Date): boolean {
  const known = events.filter((event) => event.occurredAt.getTime() <= cutoff.getTime());
  return latestConsentDecisions(known).health_data_processing === "withdrawn";
}
