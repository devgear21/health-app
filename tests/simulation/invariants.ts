// Invariants every Simulation result must satisfy, whatever the policy or population.
import { Decimal } from "@/domain/scoring/decimal";

export type ResultRow = {
  participantId: string;
  eligibility: "eligible" | "provisional";
  reasons: string[];
  health: string | null; improvement: string | null; overall: string | null;
  ranks: { health: number | null; improvement: number | null; overall: number | null };
  markers: Record<string, { maintenanceEligible: boolean; selectedImprovement: string; weight: string; currentScore: string; baselineScore: string }>;
};

export function invariantViolations(rows: ResultRow[], policy: { healthShare: string; improvementShare: string; maintenanceCredit: string; healthyBandMinimum?: string }): string[] {
  const violations: string[] = [];
  const fail = (row: ResultRow, message: string) => violations.push(`${row.participantId}: ${message}`);
  for (const row of rows) {
    if (row.eligibility === "provisional") {
      if (row.health !== null || row.improvement !== null || row.overall !== null) fail(row, "provisional row carries a score (provisional must never be scored, not even as zero)");
      if (row.ranks.health !== null || row.ranks.improvement !== null || row.ranks.overall !== null) fail(row, "provisional row is ranked");
      if (!row.reasons.length) fail(row, "unranked without a reason");
      continue;
    }
    if (row.health === null || row.improvement === null || row.overall === null) { fail(row, "eligible row missing a score"); continue; }
    for (const [name, value] of [["health", row.health], ["improvement", row.improvement], ["overall", row.overall]] as const) {
      const score = new Decimal(value);
      if (score.lt(0) || score.gt(100)) fail(row, `${name} score ${value} outside 0-100`);
    }
    if (row.ranks.health === null || row.ranks.improvement === null || row.ranks.overall === null) fail(row, "eligible row missing a rank");
    const expectedOverall = new Decimal(row.health).times(policy.healthShare).div(100).plus(new Decimal(row.improvement).times(policy.improvementShare).div(100));
    if (!expectedOverall.minus(row.overall).abs().lte("1e-9")) fail(row, `overall ${row.overall} is not the configured blend (${expectedOverall.toString()})`);
    const weights = Object.values(row.markers).reduce((sum, marker) => sum.plus(marker.weight), new Decimal(0));
    if (!weights.eq(100)) fail(row, `active weights sum to ${weights.toString()}`);
    for (const [marker, trace] of Object.entries(row.markers)) {
      if (new Decimal(trace.selectedImprovement).lt(0)) fail(row, `${marker} improvement negative`);
      if (trace.maintenanceEligible && new Decimal(trace.selectedImprovement).lt(policy.maintenanceCredit)) fail(row, `${marker} maintenance credit not applied`);
      const band = policy.healthyBandMinimum;
      if (band && trace.maintenanceEligible && (new Decimal(trace.baselineScore).lt(band) || new Decimal(trace.currentScore).lt(band))) fail(row, `${marker} maintenance credit without being inside the healthy band at both ends`);
    }
  }
  for (const board of ["health", "improvement", "overall"] as const) {
    const ranked = rows.filter((row) => row[board] !== null && row.ranks[board] !== null);
    for (const row of ranked) {
      const better = ranked.filter((other) => new Decimal(other[board]!).gt(row[board]!)).length;
      if (row.ranks[board] !== better + 1) fail(row, `${board} rank ${row.ranks[board]} but ${better} scores are strictly higher`);
    }
  }
  return violations;
}
