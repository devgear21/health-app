import { and, desc, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { groups, importBatches, importRows, memberships, roleGrants } from "@/server/db/schema";

import { ImportAdmin } from "./import-admin";

export default async function ImportAdminPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [scope] = await db.select({ groupId: groups.id, groupName: groups.name }).from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .innerJoin(roleGrants, and(
      eq(roleGrants.groupId, memberships.groupId),
      eq(roleGrants.userId, memberships.userId),
      eq(roleGrants.role, "competition_admin"),
      isNull(roleGrants.revokedAt),
    ))
    .where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active")))
    .limit(1);
  if (!scope) return <main className="auth-shell"><section className="auth-card"><p className="eyebrow">Access restricted</p><h1>Import administrator role required</h1></section></main>;

  const batches = await db.select({
    id: importBatches.id,
    schemaVersion: importBatches.schemaVersion,
    fileHash: importBatches.fileHash,
    state: importBatches.state,
    totalRows: importBatches.totalRows,
    importedRows: importBatches.importedRows,
    replayedRows: importBatches.replayedRows,
    failedRows: importBatches.failedRows,
    createdAt: importBatches.createdAt,
    completedAt: importBatches.completedAt,
  }).from(importBatches).where(eq(importBatches.groupId, scope.groupId)).orderBy(desc(importBatches.createdAt)).limit(30);
  const failures = batches.length === 0 ? [] : await db.select({
    batchId: importRows.batchId,
    line: importRows.line,
    errorCode: importRows.errorCode,
  }).from(importRows).innerJoin(importBatches, eq(importBatches.id, importRows.batchId)).where(and(
    eq(importBatches.groupId, scope.groupId), eq(importRows.state, "failed"),
  )).orderBy(desc(importRows.createdAt)).limit(100);

  return <ImportAdmin
    groupId={scope.groupId}
    groupName={scope.groupName}
    batches={batches.map((batch) => ({
      ...batch,
      fileHash: batch.fileHash.slice(0, 12),
      createdAt: batch.createdAt.toISOString(),
      completedAt: batch.completedAt?.toISOString() ?? null,
    }))}
    failures={failures.flatMap((failure) => failure.errorCode ? [{ ...failure, errorCode: failure.errorCode }] : [])}
  />;
}
