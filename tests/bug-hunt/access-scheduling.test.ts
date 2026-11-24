import { describe, expect, it } from "vitest";

import { buildMarkerGraphs, buildScoreGraph } from "@/domain/dashboard/progress";
import { parseEnvironment } from "@/domain/deployment/environment";
import { canonicalJson, sanitizeCalculationTrace } from "@/domain/exports/review-bundle";
import { healthDataWithdrawnAt, latestConsentDecisions } from "@/domain/profiles/consent";

describe("bug hunt: access, profiles, scheduling, dashboard", () => {
  // BUG ACC-1: latestConsentDecisions keeps whichever event came first on a timestamp tie, so a withdrawal and a
  // grant recorded in the same millisecond resolve by row order (the queries have no ORDER BY).
  it.fails("ACC-1 consent state does not depend on event order when timestamps tie", () => {
    const at = new Date("2027-03-01T10:00:00.000Z");
    const granted = { purpose: "health_data_processing", decision: "granted", occurredAt: at } as const;
    const withdrawn = { purpose: "health_data_processing", decision: "withdrawn", occurredAt: at } as const;
    expect(latestConsentDecisions([withdrawn, granted])).toEqual(latestConsentDecisions([granted, withdrawn]));
    const cutoff = new Date("2027-03-02T02:00:00Z");
    expect(healthDataWithdrawnAt([withdrawn, granted], cutoff)).toBe(healthDataWithdrawnAt([granted, withdrawn], cutoff));
  });

  // BUG ACC-2: rangeStart uses setUTCMonth, which overflows at month ends (Aug 31 - 6 months = "Feb 31" = Mar 3).
  it.fails("ACC-2 the 6-month and 12-month graph ranges start on the right day at month ends and leap days", () => {
    const now = new Date("2026-08-31T12:00:00Z");
    expect(buildMarkerGraphs({ readings: [], trace: {}, activeMarkers: ["vo2"], range: "6m", now })[0]!.from).toBe("2026-02-28");
    const score = buildScoreGraph({ updates: [{ publishedAt: new Date("2026-03-01T09:00:00Z"), overallScore: "50" }], range: "6m", now });
    expect(score.points).toHaveLength(1);
    expect(buildScoreGraph({ updates: [], range: "12m", now: new Date("2028-02-29T12:00:00Z") }).from).toBe("2027-02-28");
  });

  // BUG ACC-3: the production check only rejects paths starting with "/tmp/", so "/tmp" itself is accepted.
  it.fails("ACC-3 production refuses /tmp itself as the private evidence storage root", () => {
    expect(() => parseEnvironment({
      DATABASE_URL: "postgres://u:p@db.example/health?sslmode=require",
      BETTER_AUTH_URL: "https://health.example",
      BETTER_AUTH_SECRET: "x".repeat(40),
      SMTP_HOST: "smtp.example", SMTP_PORT: "587", MAIL_FROM: "app@health.example",
      PRIVACY_NOTICE_VERSION: "v1",
      PRIVATE_STORAGE_ROOT: "/tmp",
      NODE_ENV: "production", DEPLOYMENT_ENVIRONMENT: "production",
      TRUSTED_PROXY_CONFIGURED: "true", TRANSPORT_SECURITY_VERIFIED: "true",
      STORAGE_ENCRYPTION_VERIFIED: "true", BACKUP_RESTORE_VERIFIED: "true",
    })).toThrow();
  });

  // BUG ACC-4: canonicalJson sorts keys with localeCompare (locale/ICU dependent, case-folding), so an independent
  // reviewer recomputing "sorted-json-v1" with an ordinary code-point key sort gets a different content hash.
  it.fails("ACC-4 canonical JSON orders keys by code point so the hash is independently recomputable", () => {
    expect(canonicalJson({ a: 1, B: 2 })).toBe('{"B":2,"a":1}');
  });

  // BUG ACC-5: sanitizeCalculationTrace drops `evidence` but the same measurement ids survive in
  // markers[*].currentSelectedIds / baselineSelectedIds, which every ranked snapshot carries.
  it.fails("ACC-5 the review export's sanitized trace does not carry the measurement ids it strips from evidence", () => {
    const sanitized = sanitizeCalculationTrace({
      healthScore: "82",
      markers: { vo2: { currentScore: "80", baselineSelectedIds: ["measurement-base"], currentSelectedIds: ["measurement-secret"] } },
      evidence: { current: { vo2: { selectedIds: ["measurement-secret"], reading: "42" } } },
    });
    expect(JSON.stringify(sanitized)).not.toMatch(/measurement-secret/);
  });
});
