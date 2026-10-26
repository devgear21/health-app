import { z } from "zod";

export const updateOwnProfileInput = z.object({
  alias: z.string().trim().min(1).max(80),
  timeZone: z.string().trim().min(1).max(100).refine((value) => {
    try { new Intl.DateTimeFormat("en", { timeZone: value }).format(); return true; } catch { return false; }
  }, "Invalid IANA time zone"),
  privacyPreset: z.enum(["score_rank", "marker_scores", "approved_measurements"]),
  correlationId: z.string().uuid(),
});

export const recordConsentInput = z.object({
  purpose: z.enum(["participation", "health_data_processing", "evidence_files"]),
  decision: z.enum(["acknowledged", "granted", "withdrawn"]),
}).superRefine((value, context) => {
  if (value.purpose === "participation" && value.decision === "granted") {
    context.addIssue({ code: "custom", message: "Participation uses acknowledgement, not consent" });
  }
  if (value.purpose !== "participation" && value.decision === "acknowledged") {
    context.addIssue({ code: "custom", message: "Processing purposes use grant or withdrawal" });
  }
});
