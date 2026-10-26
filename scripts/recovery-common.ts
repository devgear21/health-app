import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { recoveryManifestSchema, validateArchiveEntries, verifyRecoveryContents, type RecoveryManifest } from "../src/domain/deployment/recovery";

export async function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve(Buffer.concat(stdout).toString("utf8")) : reject(new Error(`${command}_failed:${code}:${Buffer.concat(stderr).toString("utf8").trim().slice(0, 300)}`)));
  });
}

export async function withVerifiedBundle<T>(encryptedPath: string, callback: (root: string, manifest: RecoveryManifest) => Promise<T>): Promise<T> {
  const root = await mkdtemp(path.join(os.tmpdir(), "health-restore-"));
  try {
    const archive = path.join(root, "bundle.tar");
    const extracted = path.join(root, "extracted");
    await run("gpg", ["--batch", "--quiet", "--output", archive, "--decrypt", encryptedPath]);
    const entries = (await run("tar", ["-tf", archive])).split("\n").filter(Boolean);
    validateArchiveEntries(entries);
    const verboseEntries = (await run("tar", ["-tvf", archive])).split("\n").filter(Boolean);
    if (verboseEntries.length !== entries.length || verboseEntries.some((entry) => entry[0] !== "-" && entry[0] !== "d")) throw new Error("unsafe_archive_entry_type");
    await run("mkdir", ["-m", "700", extracted]);
    await run("tar", ["-C", extracted, "-xf", archive]);
    const manifest = recoveryManifestSchema.parse(JSON.parse(await readFile(path.join(extracted, "manifest.json"), "utf8")));
    const files = new Map<string, Uint8Array>();
    files.set("database.dump", await readFile(path.join(extracted, manifest.database.path)));
    for (const file of manifest.privateStorage) files.set(`private-storage/${file.path}`, await readFile(path.join(extracted, "private-storage", file.path)));
    verifyRecoveryContents(manifest, files);
    return await callback(extracted, manifest);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
