export type EvidenceIssueCategory = "missing" | "expired" | "method_mismatch" | "device_mismatch";

export type EvidenceIssue = {
  participantId: string;
  alias: string;
  marker: string;
  category: EvidenceIssueCategory;
  reasonCode: string;
};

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
      const reason = reasonCode.slice(separator + 1);
      let category: EvidenceIssueCategory | null = null;
      if (reason.includes("method") && reason.includes("device")) category = "method_mismatch";
      else if (reason.includes("method_changed") || reason.includes("method_mismatch")) category = "method_mismatch";
      else if (reason.includes("device_changed") || reason.includes("device_mismatch")) category = "device_mismatch";
      else if (reason.includes("expired")) category = "expired";
      else if (reason.includes("missing") || reason.includes("incomplete") || reason.includes("minimum_")) category = "missing";
      if (!category) continue;
      const key = `${snapshot.participantId}:${marker}:${category}`;
      if (!issues.has(key)) issues.set(key, { participantId: snapshot.participantId, alias: snapshot.alias, marker, category, reasonCode });
    }
  }
  return [...issues.values()].sort((left, right) =>
    left.category.localeCompare(right.category) || left.alias.localeCompare(right.alias) || left.marker.localeCompare(right.marker));
}
