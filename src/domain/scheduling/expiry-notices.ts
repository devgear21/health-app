import type { MarkerKey } from "@/domain/policies/config";
import type { DueExpiry, NoticeKind } from "./whats-due";
import { markerNamesInText } from "@/domain/policies/markers";

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * Each current marker's expiry date from a stored score snapshot trace (`evidence.current[marker].expiresOn`), with the
 * window length of the evidence that leaves then. Traces stored before the window length was recorded have none.
 */
export function expiriesFromTrace(trace: unknown, scope: { participantId: string; seasonId: string }): DueExpiry[] {
  return Object.entries(record(record(record(trace).evidence).current)).flatMap(([marker, value]): DueExpiry[] => {
    const evidence = record(value);
    if (typeof evidence.expiresOn !== "string") return [];
    const reasons = Array.isArray(evidence.reasons) ? evidence.reasons : [];
    const expiry: DueExpiry = { ...scope, marker, expiresOn: evidence.expiresOn, expired: reasons.includes(`${marker}_evidence_expired`) };
    return [typeof evidence.expiryWindowDays === "number" ? { ...expiry, windowDays: evidence.expiryWindowDays } : expiry];
  });
}


function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** An open expiry notice as the home screen shows it. */
export type Notice = { id: string; kind: NoticeKind; text: string; simulation: boolean };

const noticeKinds: readonly NoticeKind[] = ["warning", "expired"];
const isNoticeKind = (value: string): value is NoticeKind => (noticeKinds as readonly string[]).includes(value);

/** A stored notice row as the app shows it, or null when its kind is not one the app knows. */
export function noticeFromRow(row: { id: string; kind: string; marker: string; expiresOn: string; mode: "simulation" | "official" }): Notice | null {
  if (!isNoticeKind(row.kind)) return null;
  return { id: row.id, kind: row.kind, text: expiryNoticeText({ kind: row.kind, marker: row.marker, expiresOn: row.expiresOn }), simulation: row.mode === "simulation" };
}

/** The in-app text of an expiry notice. Shown only to the participant, so it names the marker (never its value). */
export function expiryNoticeText(notice: { kind: NoticeKind; marker: string; expiresOn: string }): string {
  const name = markerNamesInText[notice.marker as MarkerKey] ?? notice.marker;
  return notice.kind === "warning"
    ? `Your ${name} reading stops counting on ${shortDate(notice.expiresOn)}. Add a new one to keep it in your score.`
    : `Your ${name} reading stopped counting on ${shortDate(notice.expiresOn)}. It stays in your history; add a new one to count it again.`;
}
