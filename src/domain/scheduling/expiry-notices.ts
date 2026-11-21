import type { MarkerKey } from "@/domain/policies/config";
import type { DueExpiry, NoticeKind } from "./whats-due";

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Each current marker's expiry date from a stored score snapshot trace (`evidence.current[marker].expiresOn`). */
export function expiriesFromTrace(trace: unknown, scope: { participantId: string; seasonId: string }): DueExpiry[] {
  return Object.entries(record(record(record(trace).evidence).current)).flatMap(([marker, value]): DueExpiry[] => {
    const evidence = record(value);
    if (typeof evidence.expiresOn !== "string") return [];
    const reasons = Array.isArray(evidence.reasons) ? evidence.reasons : [];
    return [{ ...scope, marker, expiresOn: evidence.expiresOn, expired: reasons.includes(`${marker}_evidence_expired`) }];
  });
}

const markerNames: Record<MarkerKey, string> = { vo2: "VO₂ max", waist_height: "waist-to-height", hba1c: "HbA1c", resting_heart_rate: "resting heart rate", body_fat: "body fat", sleep: "sleep" };

function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** The in-app text of an expiry notice. Shown only to the participant, so it names the marker (never its value). */
export function expiryNoticeText(notice: { kind: NoticeKind; marker: string; expiresOn: string }): string {
  const name = markerNames[notice.marker as MarkerKey] ?? notice.marker;
  return notice.kind === "warning"
    ? `Your ${name} reading stops counting on ${shortDate(notice.expiresOn)}. Add a new one to keep it in your score.`
    : `Your ${name} reading stopped counting on ${shortDate(notice.expiresOn)}. It stays in your history; add a new one to count it again.`;
}
