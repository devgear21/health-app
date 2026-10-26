import { and, count, desc, eq, isNull, max, sql } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { projectEvidenceIssues } from "@/domain/operations/evidence-issues";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { authorizationFailures, calculationRuns, evidenceFiles, groups, importBatches, jobs, measurements, memberships, participants, publications, roleGrants, scoreSnapshots, seasons } from "@/server/db/schema";

const markerNames: Record<string, string> = {
  vo2: "VO₂ max",
  waist_height: "Waist-to-height",
  hba1c: "HbA1c",
  blood_pressure: "Blood pressure",
  body_fat: "Body fat",
  sleep: "Sleep",
};
const measurementMarker: Record<string, string> = { vo2_max: "vo2", waist_circumference: "waist_height" };

export default async function OperationsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [scope] = await db.select({ groupId: groups.id, groupName: groups.name }).from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .innerJoin(roleGrants, and(
      eq(roleGrants.groupId, memberships.groupId), eq(roleGrants.userId, memberships.userId),
      eq(roleGrants.role, "competition_admin"), isNull(roleGrants.revokedAt),
    ))
    .where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active"))).limit(1);
  if (!scope) return <main className="auth-shell"><section className="auth-card"><p className="eyebrow">Access restricted</p><h1>Operations role required</h1></section></main>;

  const [latestRun] = await db.select({
    id: calculationRuns.id,
    seasonId: seasons.id,
    seasonName: seasons.name,
    endpointStartsOn: seasons.endpointStartsOn,
    completedAt: calculationRuns.completedAt,
  }).from(calculationRuns).innerJoin(seasons, eq(seasons.id, calculationRuns.seasonId))
    .where(and(eq(seasons.groupId, scope.groupId), eq(calculationRuns.state, "completed")))
    .orderBy(desc(calculationRuns.completedAt)).limit(1);

  const [snapshotRows, captureRows, unpublishedRuns, fileStates, importStates, failedJobs, [authorizationFailureCount]] = await Promise.all([
    latestRun ? db.select({ participantId: scoreSnapshots.participantId, alias: participants.alias, reasonCodes: scoreSnapshots.reasonCodes })
      .from(scoreSnapshots).innerJoin(participants, eq(participants.id, scoreSnapshots.participantId))
      .where(eq(scoreSnapshots.runId, latestRun.id)) : Promise.resolve([]),
    db.select({ participantId: measurements.participantId, marker: measurements.marker, capturedAt: max(measurements.capturedAt) })
      .from(measurements).innerJoin(participants, eq(participants.id, measurements.participantId))
      .where(eq(participants.groupId, scope.groupId)).groupBy(measurements.participantId, measurements.marker),
    db.select({ id: calculationRuns.id, seasonName: seasons.name, completedAt: calculationRuns.completedAt })
      .from(calculationRuns).innerJoin(seasons, eq(seasons.id, calculationRuns.seasonId))
      .leftJoin(publications, eq(publications.runId, calculationRuns.id))
      .where(and(eq(seasons.groupId, scope.groupId), eq(calculationRuns.state, "completed"), isNull(publications.id)))
      .orderBy(desc(calculationRuns.completedAt)).limit(20),
    db.select({ state: evidenceFiles.state, total: count() }).from(evidenceFiles)
      .where(eq(evidenceFiles.groupId, scope.groupId)).groupBy(evidenceFiles.state),
    db.select({ state: importBatches.state, total: count() }).from(importBatches)
      .where(eq(importBatches.groupId, scope.groupId)).groupBy(importBatches.state),
    db.select({ id: jobs.id, type: jobs.type, attempts: jobs.attempts, errorCode: jobs.lastErrorCode, createdAt: jobs.createdAt })
      .from(jobs)
      .innerJoin(calculationRuns, sql`${jobs.payload}->>'runId' = ${calculationRuns.id}::text`)
      .innerJoin(seasons, eq(seasons.id, calculationRuns.seasonId))
      .where(and(eq(seasons.groupId, scope.groupId), eq(jobs.state, "failed")))
      .orderBy(desc(jobs.createdAt)).limit(20),
    db.select({ total: count() }).from(authorizationFailures).where(and(eq(authorizationFailures.groupId, scope.groupId), sql`${authorizationFailures.occurredAt} >= now() - interval '24 hours'`)),
  ]);

  const issues = latestRun ? projectEvidenceIssues({
    snapshots: snapshotRows,
    latestCaptures: captureRows.flatMap((row) => row.capturedAt ? [{ participantId: row.participantId, marker: measurementMarker[row.marker] ?? row.marker, capturedAt: row.capturedAt }] : []),
    endpointStartsOn: latestRun.endpointStartsOn,
  }) : [];
  const quarantinedFiles = fileStates.find((row) => row.state === "quarantined")?.total ?? 0;
  const failedImportBatches = importStates.filter((row) => row.state === "failed" || row.state === "completed_with_errors").reduce((sum, row) => sum + row.total, 0);

  return <main className="admin-shell">
    <header className="admin-header"><div><Link className="wordmark" href="/">Health Leaderboard</Link><p className="eyebrow">{scope.groupName}</p><h1>Operations</h1><p className="lede">Privacy-safe exceptions from immutable calculation, import and file-processing state.</p></div><div className="evidence-actions">{latestRun && <a className="button primary" href={`/api/admin/groups/${scope.groupId}/seasons/${latestRun.seasonId}/export`}>Download review bundle</a>}<Link className="button ghost" href="/admin/data-rights">Data rights</Link><Link className="button ghost" href="/admin/imports">Imports</Link><Link className="button ghost" href="/admin/seasons">Seasons</Link></div></header>
    <section className="operations-summary" aria-label="Operational exception counts">
      <article><span>Evidence issues</span><strong>{issues.length}</strong></article>
      <article><span>Unpublished runs</span><strong>{unpublishedRuns.length}</strong></article>
      <article><span>Quarantined files</span><strong>{quarantinedFiles}</strong></article>
      <article><span>Import batches with failures</span><strong>{failedImportBatches}</strong></article>
      <article><span>Failed jobs</span><strong>{failedJobs.length}</strong></article>
      <article><span>Authorization denials (24 h)</span><strong>{authorizationFailureCount?.total ?? 0}</strong></article>
    </section>
    <div className="admin-grid operations-grid">
      <section className="panel" aria-labelledby="evidence-issues-heading"><div className="section-heading"><div><p className="eyebrow">Latest completed calculation</p><h2 id="evidence-issues-heading">Evidence exceptions</h2></div><span className="count">{issues.length}</span></div>
        {latestRun ? <p className="quiet">{latestRun.seasonName} · completed {latestRun.completedAt?.toLocaleString()}</p> : <p className="empty-state">No completed calculation is available.</p>}
        <div className="operation-exceptions">{issues.map((issue) => <article key={`${issue.participantId}:${issue.marker}:${issue.category}`}><div><strong>{issue.alias}</strong><small>{markerNames[issue.marker] ?? issue.marker.replaceAll("_", " ")}</small></div><span className={`status ${issue.category}`}>{issue.category.replaceAll("_", " ")}</span><small>{issue.reasonCode}</small></article>)}{latestRun && issues.length === 0 && <p className="empty-state">No missing, stale, method or device exceptions in this calculation.</p>}</div>
      </section>
      <section className="panel" aria-labelledby="publication-ops-heading"><div className="section-heading"><div><p className="eyebrow">Publication control</p><h2 id="publication-ops-heading">Completed but unpublished</h2></div><span className="count">{unpublishedRuns.length}</span></div><div className="operation-list">{unpublishedRuns.map((run) => <article key={run.id}><div><strong>{run.seasonName}</strong><small>{run.completedAt?.toLocaleString() ?? "Completion time unavailable"}</small></div><span className="status pending">review required</span></article>)}{unpublishedRuns.length === 0 && <p className="empty-state">Every completed calculation has a publication record.</p>}</div></section>
      <section className="panel" aria-labelledby="processing-heading"><div className="section-heading"><div><p className="eyebrow">Processing</p><h2 id="processing-heading">Files and jobs</h2></div></div><dl className="detail-list"><div><dt>Quarantined evidence files</dt><dd>{quarantinedFiles}</dd></div><div><dt>Failed jobs</dt><dd>{failedJobs.length}</dd></div></dl>{failedJobs.map((job) => <div className="failed-job" key={job.id}><strong>{job.type}</strong><span>{job.errorCode ?? "bounded_failure"} · {job.attempts} attempts</span></div>)}</section>
    </div>
  </main>;
}
