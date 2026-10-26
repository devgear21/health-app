import { describe, expect, it } from "vitest";

import { sha256Bytes, validateArchiveEntries, verifyRecoveryContents } from "@/domain/deployment/recovery";

describe("encrypted recovery bundle verification", () => {
  const database = Buffer.from("database-dump");
  const evidence = Buffer.from("private-evidence");
  const manifest = {
    formatVersion: "health-backup-v1",
    createdAt: "2026-10-23T08:00:00Z",
    database: { path: "database.dump", sha256: sha256Bytes(database), byteSize: database.byteLength },
    privateStorage: [{ path: "aa/bb", sha256: sha256Bytes(evidence), byteSize: evidence.byteLength }],
  };

  it("verifies every database and private-storage byte against the manifest", () => {
    expect(verifyRecoveryContents(manifest, new Map([["database.dump", database], ["private-storage/aa/bb", evidence]]))).toEqual(manifest);
  });

  it("fails closed on missing or modified bytes", () => {
    expect(() => verifyRecoveryContents(manifest, new Map([["database.dump", database]]))).toThrow(/backup_integrity_failed/);
    expect(() => verifyRecoveryContents(manifest, new Map([["database.dump", database], ["private-storage/aa/bb", Buffer.from("changed")]]))).toThrow(/backup_integrity_failed/);
  });

  it("rejects archive and manifest path traversal", () => {
    expect(() => validateArchiveEntries(["manifest.json", "../escape"])).toThrow("unsafe_archive_path");
    expect(() => verifyRecoveryContents({ ...manifest, privateStorage: [{ ...manifest.privateStorage[0], path: "../escape" }] }, new Map())).toThrow(/Unsafe storage path/);
  });
});
