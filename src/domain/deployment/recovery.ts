import { createHash } from "node:crypto";

import { z } from "zod";

export const recoveryManifestSchema = z.object({
  formatVersion: z.literal("health-backup-v1"),
  createdAt: z.string().datetime({ offset: true }),
  database: z.object({ path: z.literal("database.dump"), sha256: z.string().regex(/^[a-f0-9]{64}$/), byteSize: z.number().int().nonnegative() }),
  privateStorage: z.array(z.object({ path: z.string().min(1), sha256: z.string().regex(/^[a-f0-9]{64}$/), byteSize: z.number().int().nonnegative() })).superRefine((files, context) => {
    const paths = new Set<string>();
    files.forEach((file, index) => {
      if (file.path.startsWith("/") || file.path.split("/").includes("..") || file.path.includes("\\")) context.addIssue({ code: "custom", path: [index, "path"], message: "Unsafe storage path" });
      if (paths.has(file.path)) context.addIssue({ code: "custom", path: [index, "path"], message: "Duplicate storage path" });
      paths.add(file.path);
    });
  }),
});

export type RecoveryManifest = z.infer<typeof recoveryManifestSchema>;

export function sha256Bytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function validateArchiveEntries(entries: string[]): void {
  for (const entry of entries) {
    const parts = entry.split("/");
    if (entry.startsWith("/") || entry.includes("\\") || parts.includes("..")) throw new Error("unsafe_archive_path");
  }
}

export function verifyRecoveryContents(manifestInput: unknown, files: Map<string, Uint8Array>): RecoveryManifest {
  const manifest = recoveryManifestSchema.parse(manifestInput);
  const expected = [manifest.database, ...manifest.privateStorage.map((file) => ({ ...file, path: `private-storage/${file.path}` }))];
  for (const entry of expected) {
    const bytes = files.get(entry.path);
    if (!bytes || bytes.byteLength !== entry.byteSize || sha256Bytes(bytes) !== entry.sha256) throw new Error(`backup_integrity_failed:${entry.path}`);
  }
  return manifest;
}
