import "server-only";

import { mkdir, open, readFile, rename, rm, unlink } from "node:fs/promises";
import path from "node:path";

import { env } from "@/server/env";

function resolveKey(key: string): string {
  if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid private storage key");
  const root = path.resolve(env.PRIVATE_STORAGE_ROOT);
  const resolved = path.resolve(root, key);
  if (!resolved.startsWith(`${root}${path.sep}`)) throw new Error("Private storage path escaped its root");
  return resolved;
}

export async function writePrivateFile(key: string, bytes: Uint8Array): Promise<void> {
  const destination = resolveKey(key);
  await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  const handle = await open(destination, "wx", 0o600);
  try {
    await handle.writeFile(bytes);
  } finally {
    await handle.close();
  }
}

export async function readPrivateFile(key: string): Promise<Buffer> {
  return readFile(resolveKey(key));
}

export async function removePrivateFile(key: string): Promise<void> {
  await unlink(resolveKey(key)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

export type StagedPrivateDeletion = { staged: Array<{ source: string; destination: string }>; missing: number };

export async function stagePrivateFilesForDeletion(keys: string[], operationId: string): Promise<StagedPrivateDeletion> {
  if (!/^[a-f0-9-]{36}$/.test(operationId)) throw new Error("Invalid deletion operation ID");
  const root = path.resolve(env.PRIVATE_STORAGE_ROOT);
  const stagingRoot = path.join(root, ".deletion-staging", operationId);
  await mkdir(stagingRoot, { recursive: true, mode: 0o700 });
  const staged: StagedPrivateDeletion["staged"] = [];
  let missing = 0;
  try {
    for (const [index, key] of [...new Set(keys)].entries()) {
      const source = resolveKey(key);
      const destination = path.join(stagingRoot, String(index));
      try {
        await rename(source, destination);
        staged.push({ source, destination });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") missing += 1;
        else throw error;
      }
    }
    return { staged, missing };
  } catch (error) {
    await rollbackStagedPrivateDeletion({ staged, missing });
    throw error;
  }
}

export async function rollbackStagedPrivateDeletion(deletion: StagedPrivateDeletion): Promise<void> {
  for (const item of [...deletion.staged].reverse()) {
    await mkdir(path.dirname(item.source), { recursive: true, mode: 0o700 });
    await rename(item.destination, item.source).catch(() => undefined);
  }
}

export async function finalizeStagedPrivateDeletion(deletion: StagedPrivateDeletion): Promise<void> {
  for (const item of deletion.staged) await rm(item.destination, { force: true });
}

export async function finalizePrivateDeletionOperation(operationId: string): Promise<void> {
  if (!/^[a-f0-9-]{36}$/.test(operationId)) throw new Error("Invalid deletion operation ID");
  await rm(path.join(path.resolve(env.PRIVATE_STORAGE_ROOT), ".deletion-staging", operationId), { recursive: true, force: true });
}
