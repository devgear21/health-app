export type ComparisonContext = { normalizedUnit: string; method: string; deviceModel?: string; condition?: string; profileVersion: string; heightVersion?: string; referenceVersion: string; correctionLineage?: string };
export function classifyComparability(baseline: ComparisonContext, current: ComparisonContext): { comparable: true; reasons: [] } | { comparable: false; reasons: string[] } {
  const reasons: string[] = [];
  if (baseline.normalizedUnit !== current.normalizedUnit) reasons.push("normalized_unit_changed");
  if (baseline.method !== current.method) reasons.push("method_changed");
  if ((baseline.deviceModel ?? "") !== (current.deviceModel ?? "")) reasons.push("device_changed");
  if ((baseline.condition ?? "") !== (current.condition ?? "")) reasons.push("condition_changed");
  if (baseline.profileVersion !== current.profileVersion) reasons.push("profile_version_changed");
  if ((baseline.heightVersion ?? "") !== (current.heightVersion ?? "")) reasons.push("height_version_changed");
  if (baseline.referenceVersion !== current.referenceVersion) reasons.push("reference_version_changed");
  if ((baseline.correctionLineage ?? "") !== (current.correctionLineage ?? "")) reasons.push("correction_lineage_changed");
  return reasons.length ? { comparable: false, reasons } : { comparable: true, reasons: [] };
}
