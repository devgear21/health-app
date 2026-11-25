export type EvidenceIssueCategory = "missing" | "expired" | "method_mismatch" | "device_mismatch";

export type EvidenceIssue = {
  participantId: string;
  alias: string;
  marker: string;
  category: EvidenceIssueCategory;
  reasonCode: string;
};

/**
 * The operations category of every reason code the calculation emits. "ignored" codes are deliberately left off the
 * evidence-issues list: they are not missing, expired, method or device problems (clinical withholds, reference or
 * profile gaps, version changes, spread and window limits). A unit test fails when the calculation emits a code that
 * is in neither group, so a new code can't be dropped silently.
 */
const reasonCategories: Record<string, EvidenceIssueCategory | "ignored"> = {
  // Engine, per marker.
  baseline_missing: "missing",
  current_missing: "missing",
  not_comparable: "ignored",
  // Marker evaluation.
  scoring_profile_missing: "missing",
  vo2_evidence_missing: "missing",
  vo2_minimum_readings: "missing",
  vo2_method_or_device_mismatch: "method_mismatch",
  vo2_window_exceeded: "ignored",
  vo2_reference_not_found: "ignored",
  waist_required_readings: "missing",
  waist_protocol_mismatch: "method_mismatch",
  waist_height_lineage_mismatch: "ignored",
  waist_duplicate_spread_exceeded: "ignored",
  waist_ratio_below_review_floor: "ignored",
  hba1c_minimum_readings: "missing",
  hba1c_value_missing: "missing",
  hba1c_context_missing: "missing",
  hba1c_outside_lab_range: "ignored",
  hba1c_reliability_uncertain: "ignored",
  hba1c_known_diabetes: "ignored",
  hba1c_pregnancy: "ignored",
  hba1c_interpretation_needed: "ignored",
  resting_heart_rate_minimum_mornings: "missing",
  body_fat_minimum_count: "missing",
  body_fat_condition_missing: "missing",
  body_fat_comparability_mismatch: "ignored",
  body_fat_reference_not_found: "ignored",
  body_fat_below_review_floor: "ignored",
  sleep_minimum_complete_days: "missing",
  sleep_timing_incomplete: "missing",
  sleep_window_exceeded: "ignored",
  sleep_shift_work_policy_required: "ignored",
  // Comparability between baseline and current.
  method_changed: "method_mismatch",
  device_changed: "device_mismatch",
  condition_changed: "method_mismatch", // body fat measurement condition (e.g. fasted), part of how it was taken
  normalized_unit_changed: "ignored",
  profile_version_changed: "ignored",
  height_version_changed: "ignored",
  reference_version_changed: "ignored",
  correction_lineage_changed: "ignored",
};

/** The category of one reason (the part after `marker:`), or undefined for a code nobody has classified. */
export function evidenceIssueCategory(reason: string): EvidenceIssueCategory | "ignored" | undefined {
  if (Object.hasOwn(reasonCategories, reason)) return reasonCategories[reason];
  // Codes built from a marker name or a count.
  if (reason.endsWith("_evidence_expired")) return "expired";
  if (reason.endsWith("_evidence_missing")) return "missing";
  if (reason.startsWith("required_marker_missing:")) return "missing";
  if (reason.startsWith("below_minimum:")) return "ignored";
  return undefined;
}

export function projectEvidenceIssues(input: {
  snapshots: Array<{ participantId: string; alias: string; reasonCodes: unknown }>;
}): EvidenceIssue[] {
  const issues = new Map<string, EvidenceIssue>();

  for (const snapshot of input.snapshots) {
    const reasons = Array.isArray(snapshot.reasonCodes)
      ? snapshot.reasonCodes.filter((reason): reason is string => typeof reason === "string")
      : [];
    for (const reasonCode of reasons) {
      const separator = reasonCode.indexOf(":");
      if (separator < 1) continue;
      const marker = reasonCode.slice(0, separator);
      const category = evidenceIssueCategory(reasonCode.slice(separator + 1));
      if (!category || category === "ignored") continue;
      const key = `${snapshot.participantId}:${marker}:${category}`;
      if (!issues.has(key)) issues.set(key, { participantId: snapshot.participantId, alias: snapshot.alias, marker, category, reasonCode });
    }
  }
  return [...issues.values()].sort((left, right) =>
    left.category.localeCompare(right.category) || left.alias.localeCompare(right.alias) || left.marker.localeCompare(right.marker));
}
