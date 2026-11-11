import { lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { sha256Bytes, type RecoveryManifest } from "../src/domain/deployment/recovery";
import { run } from "./recovery-common";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const storageRoot = process.env.PRIVATE_STORAGE_ROOT;
  const recipient = process.env.BACKUP_GPG_RECIPIENT;
  const output = process.argv[2] ? path.resolve(process.argv[2]) : null;
  if (!databaseUrl || !storageRoot || !recipient || !output) throw new Error("Usage: BACKUP_GPG_RECIPIENT=... DATABASE_URL=... PRIVATE_STORAGE_ROOT=... pnpm backup:create /absolute/output.tar.gpg");
  if (!output.endsWith(".gpg") || output === "/" || output.startsWith(`${path.resolve(storageRoot)}${path.sep}`)) throw new Error("backup_output_must_be_an_external_gpg_file");
  await lstat(output).then(() => { throw new Error("backup_output_already_exists"); }).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; });

async function storageFiles(root: string, prefix = ""): Promise<Array<{ path: string; bytes: Buffer }>> {
  const result: Array<{ path: string; bytes: Buffer }> = [];
  for (const entry of await readdir(path.join(root, prefix), { withFileTypes: true })) {
    const relative = path.posix.join(prefix.split(path.sep).join(path.posix.sep), entry.name);
    if (entry.isSymbolicLink()) throw new Error("private_storage_symlink_refused");
    if (entry.isDirectory()) result.push(...await storageFiles(root, relative));
    else if (entry.isFile()) result.push({ path: relative, bytes: await readFile(path.join(root, relative)) });
  }
  return result;
}

  const temporary = await mkdtemp(path.join(os.tmpdir(), "health-backup-"));
  let completed = false;
  try {
    const privateCopy = path.join(temporary, "private-storage");
    await mkdir(privateCopy, { recursive: true, mode: 0o700 });
    const databaseDump = path.join(temporary, "database.dump");
    await run("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", "--file", databaseDump, databaseUrl]);
    const storage = await storageFiles(path.resolve(storageRoot));
    for (const file of storage) {
      const destination = path.join(privateCopy, file.path);
      await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
      await writeFile(destination, file.bytes, { mode: 0o600 });
    }
    const databaseBytes = await readFile(databaseDump);
    const manifest: RecoveryManifest = {
      formatVersion: "health-backup-v1",
      createdAt: new Date().toISOString(),
      database: { path: "database.dump", sha256: sha256Bytes(databaseBytes), byteSize: (await stat(databaseDump)).size },
      privateStorage: storage.map((file) => ({ path: file.path, sha256: sha256Bytes(file.bytes), byteSize: file.bytes.byteLength })),
    };
    await writeFile(path.join(temporary, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
    const archive = path.join(temporary, "bundle.tar");
    await run("tar", ["-C", temporary, "-cf", archive, "database.dump", "private-storage", "manifest.json"]);
    await mkdir(path.dirname(output), { recursive: true, mode: 0o700 });
    await run("gpg", ["--batch", "--yes", "--trust-model", "always", "--recipient", recipient, "--output", output, "--encrypt", archive]);
    completed = true;
    console.log(JSON.stringify({ status: "created", output, formatVersion: manifest.formatVersion, databaseBytes: manifest.database.byteSize, privateFileCount: manifest.privateStorage.length }));
  } finally {
    await rm(temporary, { recursive: true, force: true });
    if (!completed) await rm(output, { force: true });
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "backup_create_failed"); process.exitCode = 1; });
