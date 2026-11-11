export type EvidenceGuidance = { title: string; action: string };

export function guidanceForReasons(reasons: string[]): EvidenceGuidance {
  if (!reasons.length) return { title: "Evidence ready", action: "No action is required for this published snapshot." };
  if (reasons.some((reason) => reason.includes("context_missing") || reason.includes("context_required") || reason.includes("reliability"))) {
    return { title: "Context review needed", action: "Ask a reviewer to confirm the required measurement context. Your result remains unranked until then." };
  }
  if (reasons.some((reason) => reason.includes("not_comparable") || reason.includes("mismatch") || reason.includes("changed"))) {
    return { title: "Comparable evidence needed", action: "Use the same approved method and device across both season windows, or ask a reviewer to assess the change." };
  }
  if (reasons.some((reason) => reason.includes("minimum") || reason.includes("incomplete") || reason.includes("exactly_two"))) {
    return { title: "More readings needed", action: "Add the required readings during the configured evidence window, then request review." };
  }
  if (reasons.some((reason) => reason.includes("missing"))) {
    return { title: "Evidence missing", action: "Submit evidence for the missing season window and wait for an eligible reviewer decision." };
  }
  if (reasons.some((reason) => reason.includes("outside_scope") || reason.includes("reference_not_found"))) {
    return { title: "Outside the configured reference", action: "No score is inferred. Ask an administrator whether an approved reference applies." };
  }
  return { title: "Review required", action: "A reviewer must resolve the evidence status before this marker can contribute to a ranked score." };
}
