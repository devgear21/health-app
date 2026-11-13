import { Decimal } from "@/domain/scoring/decimal";

// Review by exception (docs/adr/0001): readings count unless flagged; a reviewer decision always wins.
export type ReviewInput = { latestDecision: string | null; flags: readonly string[] };

export function countsTowardScore(input: ReviewInput): boolean {
  return input.latestDecision ? input.latestDecision === "eligible" : input.flags.length === 0;
}

export function reviewState(input: ReviewInput): string {
  return input.latestDecision ?? (input.flags.length ? "needs_review" : "counted");
}

type Payload = Record<string, unknown>;

// Largest change from the previous reading that is plausible between measurements; anything bigger goes to a reviewer.
const thresholds: Record<string, Array<[field: string, limit: string]>> = {
  vo2_max: [["value", "10"]],
  waist_circumference: [["value", "8"]],
  hba1c: [["value", "1"]],
  blood_pressure: [["systolic", "40"], ["diastolic", "25"]],
  body_fat: [["value", "6"]],
};

export function changeFlags(marker: string, previous: Payload | null, current: Payload): string[] {
  if (!previous) return [];
  const exceeded = (thresholds[marker] ?? []).some(([field, limit]) => {
    const before = previous[field];
    const after = current[field];
    return typeof before === "string" && typeof after === "string" && new Decimal(after).minus(before).abs().gt(limit);
  });
  return exceeded ? ["large_change_from_previous"] : [];
}
